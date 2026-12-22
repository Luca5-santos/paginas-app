-- Candidate only. Outside supabase/migrations: no automatic application.
-- Validate exact Auth/Storage schema, PostgREST exposure, RLS plans and rollback in isolation first.
begin;
create schema if not exists ep_account_private;
revoke all on schema ep_account_private from public, anon, authenticated;
grant usage on schema ep_account_private to service_role, authenticated;
create table ep_account_private.jobs (
  subject uuid primary key,
  session_id uuid,
  proof_digest text,
  expires_at timestamptz,
  op uuid unique,
  phase text not null default 'proof' check (phase in ('proof','fenced','revoked')),
  touched_at timestamptz not null default now()
);
create table ep_account_private.reauth_budget (
  subject uuid primary key,
  started_at timestamptz not null,
  tries integer not null
);
alter table ep_account_private.jobs enable row level security;
alter table ep_account_private.reauth_budget enable row level security;
revoke all on all tables in schema ep_account_private from public, anon, authenticated;

-- SECURITY DEFINER is needed to inspect Auth's session rows without granting their
-- table privileges to clients. It accepts no parameters and projects one boolean.
create function ep_account_private.reader_session_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists(select 1 from auth.sessions s where s.user_id = (select auth.uid())
      and s.id::text = (select auth.jwt() ->> 'session_id')
      and (s.not_after is null or s.not_after > now()))
    and not exists(select 1 from ep_account_private.jobs j
      where j.subject = (select auth.uid()) and j.phase in ('fenced','revoked'));
$$;
revoke all on function ep_account_private.reader_session_ok() from public, anon;
grant execute on function ep_account_private.reader_session_ok() to authenticated;

-- Guard in-flight writes as well as request-time RLS snapshots. Writers and
-- the claim share one transaction-scoped subject lock. Only browser traffic
-- takes this lock; Auth's privileged FK cascades must remain functional.
create function ep_account_private.reader_write_fence()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare id uuid;
begin
 if current_user = 'authenticated' then
   id := auth.uid();
   if id is null then raise exception 'Reader session unavailable' using errcode='42501'; end if;
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ep_delete:'||id::text,0));
   if not ep_account_private.reader_session_ok() then raise exception 'Reader session unavailable' using errcode='42501'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
revoke all on function ep_account_private.reader_write_fence() from public, anon;
grant execute on function ep_account_private.reader_write_fence() to authenticated;

-- Restrictive means all existing permissive owner/visibility policies still apply.
do $$
declare k text;
begin
 foreach k in array array['reader_state','reader_directory','reader_follows','reader_profiles',
   'reader_posts','reader_likes','reader_comments'] loop
   execute format('create policy ep_deletion_session_fence on public.%I as restrictive for all to authenticated
     using ((select ep_account_private.reader_session_ok()))
     with check ((select ep_account_private.reader_session_ok()))', k);
   execute format('create trigger ep_deletion_write_fence before insert or update or delete on public.%I
      for each row execute function ep_account_private.reader_write_fence()', k);
 end loop;
end;
$$;

-- These service-only RPCs bridge REST to private state. They are not callable by
-- an anon/authenticated client; client IDs are never trusted as target IDs.
create function public.ep_deletion_live(p_subject uuid, p_sid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from auth.sessions s where s.id=p_sid and s.user_id=p_subject
  and (s.not_after is null or s.not_after>now())); $$;

create function public.ep_deletion_precheck(p_subject uuid, p_sid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select public.ep_deletion_live(p_subject,p_sid)
  and not exists(select 1 from storage.objects o where o.owner_id=p_subject::text or o.owner=p_subject)
  and not exists(select 1 from ep_account_private.jobs j where j.subject=p_subject and j.phase<>'proof'); $$;

create function public.ep_deletion_budget(p_subject uuid, p_sid uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare allowed boolean;
begin
 if not public.ep_deletion_precheck(p_subject,p_sid) then return false; end if;
 insert into ep_account_private.reauth_budget as b(subject,started_at,tries) values(p_subject,now(),1)
 on conflict(subject) do update set
   started_at=case when b.started_at <= now()-interval '15 minutes' then now() else b.started_at end,
   tries=case when b.started_at <= now()-interval '15 minutes' then 1 else b.tries+1 end
 where b.started_at <= now()-interval '15 minutes' or b.tries < 5
 returning true into allowed;
 return coalesce(allowed,false);
end;
$$;

create function public.ep_deletion_issue(p_subject uuid, p_sid uuid, p_digest text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare changed boolean;
begin
 if p_digest !~ '^[0-9a-f]{64}$' or not public.ep_deletion_precheck(p_subject,p_sid) then return false; end if;
 insert into ep_account_private.jobs as j(subject,session_id,proof_digest,expires_at)
 values(p_subject,p_sid,p_digest,now()+interval '5 minutes')
 on conflict(subject) do update set session_id=excluded.session_id, proof_digest=excluded.proof_digest,
   expires_at=excluded.expires_at, touched_at=now() where j.phase='proof'
 returning true into changed;
 return coalesce(changed,false);
end;
$$;

create function public.ep_deletion_claim(p_subject uuid, p_sid uuid, p_digest text, p_op uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare changed boolean;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ep_delete:'||p_subject::text,0));
 if not public.ep_deletion_precheck(p_subject,p_sid) then return false; end if;
 update ep_account_private.jobs set op=p_op, phase='fenced', session_id=null,
  proof_digest=null,expires_at=null,touched_at=now()
 where subject=p_subject and phase='proof' and session_id=p_sid and proof_digest=p_digest and expires_at>now()
 returning true into changed;
 return coalesce(changed,false);
end;
$$;

create function public.ep_deletion_attest_revoked(p_subject uuid, p_op uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare changed boolean;
begin
 -- Never progress on a failed/ambiguous provider revocation.
 if exists(select 1 from auth.sessions s where s.user_id=p_subject)
    or exists(select 1 from storage.objects o where o.owner_id=p_subject::text or o.owner=p_subject)
 then return false; end if;
 update ep_account_private.jobs set phase='revoked',touched_at=now()
 where subject=p_subject and op=p_op and phase='fenced'
 returning true into changed;
 return coalesce(changed,false);
end;
$$;

create function public.ep_deletion_finish(p_subject uuid, p_op uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare changed boolean;
begin
 if exists(select 1 from auth.users u where u.id=p_subject)
    or exists(select 1 from auth.sessions s where s.user_id=p_subject)
    or exists(select 1 from public.reader_state r where r.user_id=p_subject)
    or exists(select 1 from public.reader_directory d where d.user_id=p_subject)
 then return false; end if;
 delete from ep_account_private.jobs where subject=p_subject and op=p_op and phase='revoked'
 returning true into changed;
 if changed then delete from ep_account_private.reauth_budget where subject=p_subject; end if;
 return coalesce(changed,false);
end;
$$;

do $$
declare fn text;
begin
 foreach fn in array array['ep_deletion_live(uuid,uuid)','ep_deletion_precheck(uuid,uuid)',
 'ep_deletion_budget(uuid,uuid)','ep_deletion_issue(uuid,uuid,text)','ep_deletion_claim(uuid,uuid,text,uuid)',
 'ep_deletion_attest_revoked(uuid,uuid)','ep_deletion_finish(uuid,uuid)'] loop
   execute 'revoke all on function public.'||fn||' from public, anon, authenticated';
   execute 'grant execute on function public.'||fn||' to service_role';
 end loop;
end;
$$;
commit;
