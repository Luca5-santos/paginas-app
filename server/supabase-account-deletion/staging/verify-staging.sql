-- Run only on queried staging ref lruriczqnuozfmwepzta; public and auth must use synthetic fixtures.
-- No GoTrue or JWT network calls. Request claims model verified gateway claims to exercise real RLS.
begin;
do $$
begin
 if exists(select 1 from auth.users) or exists(select 1 from public.reader_state)
   or exists(select 1 from ep_account_private.jobs) then raise exception 'Not an empty synthetic lab'; end if;
 if (select count(*) from pg_policies where schemaname='public' and policyname='ep_deletion_session_fence'
     and permissive='RESTRICTIVE')<>7 then raise exception 'Missing policy'; end if;
 if (select count(*) from information_schema.triggers where trigger_schema='public'
     and trigger_name='ep_deletion_write_fence')<>21 then raise exception 'Missing trigger'; end if;
 if has_function_privilege('authenticated','public.ep_deletion_precheck(uuid,uuid)','EXECUTE')
   or has_function_privilege('anon','public.ep_deletion_claim(uuid,uuid,text,uuid)','EXECUTE')
 then raise exception 'Client can execute service operation'; end if;
end;
$$;
insert into auth.users(id,email,raw_app_meta_data) values
 ('a1000000-0000-4000-8000-000000000001','alice@ep-homologacao.invalid','{"ep_homologacao_fixture":true}'),
 ('b1000000-0000-4000-8000-000000000002','bob@ep-homologacao.invalid','{"ep_homologacao_fixture":true}');
insert into auth.sessions(id,user_id,not_after) values
 ('11000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001',now()+interval '5 minutes'),
 ('12000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000001',now()+interval '5 minutes'),
 ('13000000-0000-4000-8000-000000000003','b1000000-0000-4000-8000-000000000002',now()+interval '5 minutes');
insert into public.reader_state(user_id,payload) values
 ('a1000000-0000-4000-8000-000000000001','{"books":[],"posts":[{"id":"p-a","own":true}]}'),
 ('b1000000-0000-4000-8000-000000000002','{"books":[],"posts":[{"id":"p-b","own":true}]}');
insert into public.reader_follows(follower_id,following_id) values
 ('a1000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000002');
insert into public.reader_likes(post_owner,post_id,user_id) values
 ('a1000000-0000-4000-8000-000000000001','p-a','b1000000-0000-4000-8000-000000000002');
insert into public.reader_comments(post_owner,post_id,user_id,body) values
 ('b1000000-0000-4000-8000-000000000002','p-b','a1000000-0000-4000-8000-000000000001','synthetic');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000001","session_id":"11000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
begin
 if (select count(*) from public.reader_state)<>1
   or not exists(select 1 from public.reader_state where user_id=auth.uid()) then raise exception 'RLS scope'; end if;
 update public.reader_state set revision=2 where user_id=auth.uid();
 if not found then raise exception 'Own write denied before fence'; end if;
 update public.reader_state set revision=2 where user_id='b1000000-0000-4000-8000-000000000002';
 if found then raise exception 'Cross-scope write'; end if;
end;
$$;
reset role;
set local role service_role;
do $$
declare
 a uuid:='a1000000-0000-4000-8000-000000000001';
 s1 uuid:='11000000-0000-4000-8000-000000000001';
 s2 uuid:='12000000-0000-4000-8000-000000000002';
 op uuid:='d1000000-0000-4000-8000-000000000001';
begin
 if not public.ep_deletion_precheck(a,s1) then raise exception 'Precheck unexpectedly rejected'; end if;
 for i in 1..5 loop
   if not public.ep_deletion_budget(a,s1) then raise exception 'Early rate cutoff'; end if;
 end loop;
 if public.ep_deletion_budget(a,s2) then raise exception 'Budget is not subject-scoped'; end if;
 if not public.ep_deletion_issue(a,s1,repeat('a',64)) or not public.ep_deletion_issue(a,s2,repeat('b',64))
 then raise exception 'Could not issue proofs'; end if;
 if public.ep_deletion_claim(a,s1,repeat('a',64),op) then raise exception 'Stale proof accepted'; end if;
 if not public.ep_deletion_claim(a,s2,repeat('b',64),op) then raise exception 'Current proof rejected'; end if;
 if public.ep_deletion_claim(a,s2,repeat('b',64),op) then raise exception 'Replay accepted'; end if;
 if public.ep_deletion_attest_revoked(a,op) then raise exception 'Attested active sessions'; end if;
 if public.ep_deletion_finish(a,op) then raise exception 'Finished existing account'; end if;
end;
$$;
reset role;
set local role authenticated;
do $$
begin
 if exists(select 1 from public.reader_state) or exists(select 1 from public.reader_directory)
 then raise exception 'JWT before fence still sees data'; end if;
 update public.reader_state set revision=3 where user_id=auth.uid();
 if found then raise exception 'Fenced session still writes'; end if;
end;
$$;
select set_config('request.jwt.claims','{"sub":"b1000000-0000-4000-8000-000000000002","session_id":"13000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
do $$
begin
 if (select count(*) from public.reader_state)<>1 then raise exception 'Peer scope affected by fence'; end if;
 update public.reader_state set revision=3 where user_id=auth.uid();
 if not found then raise exception 'Peer writes affected'; end if;
end;
$$;
reset role;

-- SQL-only synthetic revocation/delete to exercise schema FKs and evidence checks.
-- The fixture never represents a real provider revocation or delete API call.
delete from auth.sessions where user_id='a1000000-0000-4000-8000-000000000001';
set local role service_role;
do $$
begin
 if not public.ep_deletion_attest_revoked('a1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001')
 then raise exception 'Failed to attest zero fixture sessions'; end if;
end;
$$;
reset role;
delete from auth.users where id='a1000000-0000-4000-8000-000000000001'
  and email='alice@ep-homologacao.invalid' and raw_app_meta_data->>'ep_homologacao_fixture'='true';
set local role service_role;
do $$
begin
 if not public.ep_deletion_finish('a1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001')
 then raise exception 'Synthetic cascade did not meet finish invariant'; end if;
end;
$$;
reset role;
do $$
begin
 if (select count(*) from public.reader_state)<>1 or (select count(*) from public.reader_profiles)<>1
   or (select count(*) from public.reader_directory)<>1 or (select count(*) from public.reader_posts)<>1
   or (select count(*) from auth.users)<>1
   or (select count(*) from auth.sessions)<>1
   or exists(select from public.reader_follows) or exists(select from public.reader_likes)
   or exists(select from public.reader_comments) or exists(select from ep_account_private.jobs)
   or exists(select from ep_account_private.reauth_budget)
   or not exists(select from public.reader_state where user_id='b1000000-0000-4000-8000-000000000002' and revision=3)
 then raise exception 'Synthetic cascade or peer integrity check failed'; end if;
end;
$$;
rollback;
select 'staging synthetic assertions passed (all test rows rolled back)' as result;
