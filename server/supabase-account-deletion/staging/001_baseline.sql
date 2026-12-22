-- HOMOLOGATION ONLY: lruriczqnuozfmwepzta, not an automatic migration.
-- Exact backend.sql and social.sql from 1aabda194c6c7e9a8b5d7d3249cc776dcf6eda80.
create table public.reader_state (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision integer not null default 1 check (revision > 0),
 payload jsonb not null check (jsonb_typeof(payload) = 'object' and payload ? 'books' and jsonb_typeof(payload->'books') = 'array' and octet_length(payload::text) <= 4194304)
);
alter table public.reader_state enable row level security;
revoke all on public.reader_state from public, anon, authenticated;
grant select, insert, update on public.reader_state to authenticated;
create policy reader_select on public.reader_state for select to authenticated using ((select auth.uid()) = user_id);
create policy reader_insert on public.reader_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy reader_update on public.reader_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);


create table public.reader_directory (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default 'Leitor(a)' check (length(display_name)<=100),
 avatar text not null default '📚' check (length(avatar)<=24),
 handle text not null unique check (length(handle)<=50)
);
create table public.reader_follows (
 follower_id uuid references public.reader_directory(user_id) on delete cascade,
 following_id uuid references public.reader_directory(user_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(follower_id,following_id), check(follower_id<>following_id)
);
create index reader_follows_target on public.reader_follows(following_id);
create table public.reader_profiles (
 user_id uuid primary key references public.reader_directory(user_id) on delete cascade,
 visibility text not null default 'private' check (visibility in ('friends','public','private')),
 content jsonb not null default '{}' check (jsonb_typeof(content)='object' and octet_length(content::text)<=4194304)
);
create table public.reader_posts (
 user_id uuid references public.reader_directory(user_id) on delete cascade,
 post_id text not null check (length(post_id)<=40),
 content jsonb not null check (jsonb_typeof(content)='object'),
 created_at timestamptz not null default now(),
 primary key(user_id,post_id)
);
create index reader_posts_time on public.reader_posts(created_at desc);
create table public.reader_likes (
 post_owner uuid, post_id text, user_id uuid references public.reader_directory(user_id) on delete cascade,
 primary key(post_owner,post_id,user_id),
 foreign key(post_owner,post_id) references public.reader_posts(user_id,post_id) on delete cascade
);
create table public.reader_comments (
 id uuid primary key default gen_random_uuid(), post_owner uuid, post_id text,
 user_id uuid not null references public.reader_directory(user_id) on delete cascade,
 body text not null check(length(trim(body)) between 1 and 1000), created_at timestamptz not null default now(),
 foreign key(post_owner,post_id) references public.reader_posts(user_id,post_id) on delete cascade
);
create index reader_comments_post on public.reader_comments(post_owner,post_id,created_at);
alter table public.reader_directory enable row level security;
alter table public.reader_follows enable row level security;
alter table public.reader_profiles enable row level security;
alter table public.reader_posts enable row level security;
alter table public.reader_likes enable row level security;
alter table public.reader_comments enable row level security;
revoke all on public.reader_directory,public.reader_follows,public.reader_profiles,public.reader_posts,public.reader_likes,public.reader_comments from public, anon, authenticated;
grant select,insert,update on public.reader_directory,public.reader_profiles to authenticated;
grant select,insert,delete on public.reader_follows,public.reader_likes,public.reader_comments to authenticated;
grant select,insert,update,delete on public.reader_posts to authenticated;
create policy directory_read on public.reader_directory for select to authenticated using (true);
create policy directory_insert on public.reader_directory for insert to authenticated with check (user_id=(select auth.uid()));
create policy directory_update on public.reader_directory for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy follows_read on public.reader_follows for select to authenticated using ((select auth.uid()) in (follower_id,following_id));
create policy follows_insert on public.reader_follows for insert to authenticated with check (follower_id=(select auth.uid()));
create policy follows_delete on public.reader_follows for delete to authenticated using (follower_id=(select auth.uid()));
create policy profiles_read on public.reader_profiles for select to authenticated using (
 user_id=(select auth.uid()) or visibility='public' or (visibility='friends'
 and exists(select 1 from public.reader_follows f where f.follower_id=(select auth.uid()) and f.following_id=user_id)
 and exists(select 1 from public.reader_follows f where f.follower_id=user_id and f.following_id=(select auth.uid())))
);
create policy profiles_insert on public.reader_profiles for insert to authenticated with check(user_id=(select auth.uid()));
create policy profiles_update on public.reader_profiles for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy posts_read on public.reader_posts for select to authenticated using (exists(select 1 from public.reader_profiles p where p.user_id=reader_posts.user_id and (p.user_id=(select auth.uid()) or p.visibility='public' or (p.visibility='friends' and exists(select 1 from public.reader_follows f where f.follower_id=(select auth.uid()) and f.following_id=p.user_id) and exists(select 1 from public.reader_follows f where f.follower_id=p.user_id and f.following_id=(select auth.uid()))))));
create policy posts_insert on public.reader_posts for insert to authenticated with check(user_id=(select auth.uid()));
create policy posts_update on public.reader_posts for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy posts_delete on public.reader_posts for delete to authenticated using(user_id=(select auth.uid()));
create policy likes_read on public.reader_likes for select to authenticated using (exists(select 1 from public.reader_posts p where p.user_id=reader_likes.post_owner and p.post_id=reader_likes.post_id and exists(select 1 from public.reader_profiles pr where pr.user_id=p.user_id and (pr.user_id=(select auth.uid()) or pr.visibility='public' or (pr.visibility='friends' and exists(select 1 from public.reader_follows f where f.follower_id=(select auth.uid()) and f.following_id=pr.user_id) and exists(select 1 from public.reader_follows f where f.follower_id=pr.user_id and f.following_id=(select auth.uid())))))));
create policy likes_insert on public.reader_likes for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.reader_posts p where p.user_id=reader_likes.post_owner and p.post_id=reader_likes.post_id and exists(select 1 from public.reader_profiles pr where pr.user_id=p.user_id and (pr.user_id=(select auth.uid()) or pr.visibility='public' or (pr.visibility='friends' and exists(select 1 from public.reader_follows f where f.follower_id=(select auth.uid()) and f.following_id=pr.user_id) and exists(select 1 from public.reader_follows f where f.follower_id=pr.user_id and f.following_id=(select auth.uid())))))));
create policy likes_delete on public.reader_likes for delete to authenticated using(user_id=(select auth.uid()));
create policy comments_read on public.reader_comments for select to authenticated using (exists(select 1 from public.reader_posts p where p.user_id=reader_comments.post_owner and p.post_id=reader_comments.post_id and exists(select 1 from public.reader_profiles pr where pr.user_id=p.user_id and (pr.user_id=(select auth.uid()) or pr.visibility='public' or (pr.visibility='friends' and exists(select 1 from public.reader_follows f where f.follower_id=(select auth.uid()) and f.following_id=pr.user_id) and exists(select 1 from public.reader_follows f where f.follower_id=pr.user_id and f.following_id=(select auth.uid())))))));
create policy comments_insert on public.reader_comments for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.reader_posts p where p.user_id=reader_comments.post_owner and p.post_id=reader_comments.post_id and exists(select 1 from public.reader_profiles pr where pr.user_id=p.user_id and (pr.user_id=(select auth.uid()) or pr.visibility='public' or (pr.visibility='friends' and exists(select 1 from public.reader_follows f where f.follower_id=(select auth.uid()) and f.following_id=pr.user_id) and exists(select 1 from public.reader_follows f where f.follower_id=pr.user_id and f.following_id=(select auth.uid())))))));
create policy comments_delete on public.reader_comments for delete to authenticated using(user_id=(select auth.uid()));
create function public.project_reader_social() returns trigger language plpgsql security invoker set search_path='' as $$
declare d jsonb := new.payload; b jsonb; s jsonb; p jsonb; books jsonb := '[]'; shelves jsonb := '[]'; post_ids text[] := '{}'; pid text;
begin
 insert into public.reader_directory(user_id,display_name,avatar,handle)
 values (new.user_id,left(coalesce(nullif(d#>>'{profile,name}',''),'Leitor(a)'),100),left(coalesce(nullif(d#>>'{profile,avatar}',''),'📚'),24),'leitor-'||left(new.user_id::text,12))
 on conflict(user_id) do update set display_name=excluded.display_name,avatar=excluded.avatar;
 for s in select value from jsonb_array_elements(case when jsonb_typeof(d->'shelves')='array' then d->'shelves' else '[]' end) limit 100 loop
  if jsonb_typeof(s->'ids')='array' then
   shelves := shelves || jsonb_build_array(jsonb_build_object('name',s->'name','ids',s->'ids','views',s->'views','kind',s->'kind','tex',s->'tex','barMode',s->'barMode','barColor',s->'barColor','view',s->'view','sort',s->'sort','label',s->'label'));
  end if;
 end loop;
 for b in select value from jsonb_array_elements(d->'books') limit 2000 loop
  if exists(select 1 from jsonb_array_elements(shelves) sh where sh->'ids' @> jsonb_build_array(b->'id')) or b->'fav'='true'::jsonb then
   books := books || jsonb_build_array(jsonb_build_object('id',b->'id','title',b->'title','author',b->'author','cover',b->'cover','rating',b->'rating','spine',b->'spine','color',b->'color','pages',b->'pages','fav',b->'fav','format',b->'format','series',b->'series','added',b->'added'));
  end if;
 end loop;
 insert into public.reader_profiles(user_id,content) values(new.user_id,jsonb_build_object(
  'bio',left(coalesce(d#>>'{profile,bio}',''),300),'about',left(coalesce(d#>>'{profile,about}',''),2000),
  'shelves',shelves,'books',books,'shelfStyle',jsonb_build_object('wall',d#>'{shelfStyle,wall}','pattern',d#>'{shelfStyle,pattern}','frame',d#>'{shelfStyle,frame}','frameMode',d#>'{shelfStyle,frameMode}','frameColor',d#>'{shelfStyle,frameColor}','back',d#>'{shelfStyle,back}','merge',d#>'{shelfStyle,merge}'),
  'badges',coalesce(d->'badges','{}')))
 on conflict(user_id) do update set content=excluded.content;
 for p in select value from jsonb_array_elements(case when jsonb_typeof(d->'posts')='array' then d->'posts' else '[]' end) where value->'own'='true'::jsonb limit 500 loop
  pid := p->>'id';
  if pid is not null and length(pid)<=40 and (p->'quote' is distinct from 'true'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(d->'quotes')='array' then d->'quotes' else '[]' end) q where q->'id'=p->'qid' and q->'published'='true'::jsonb)) then
   post_ids := array_append(post_ids,pid);
   insert into public.reader_posts(user_id,post_id,content) values(new.user_id,pid,jsonb_build_object('text',left(coalesce(p->>'text',''),10000),'title',left(coalesce(p->>'title',''),300),'author',left(coalesce(p->>'author',''),300),'cover',left(coalesce(p->>'cover',''),2000),'quote',coalesce(p->'quote','false')))
   on conflict(user_id,post_id) do update set content=excluded.content where reader_posts.content is distinct from excluded.content;
  end if;
 end loop;
 delete from public.reader_posts where user_id=new.user_id and not(post_id=any(post_ids));
 return new;
end $$;
revoke execute on function public.project_reader_social() from public,anon;
grant execute on function public.project_reader_social() to authenticated;
create trigger reader_state_social after insert or update of payload on public.reader_state for each row execute function public.project_reader_social();
update public.reader_state set payload=payload;
update public.reader_directory d set handle=case u.email when 'teste1@entrepaginas.example' then 'teste1' else 'teste2' end from auth.users u where d.user_id=u.id and u.email in ('teste1@entrepaginas.example','teste2@entrepaginas.example');
insert into public.reader_follows(follower_id,following_id)
select a.id,b.id from auth.users a cross join auth.users b where a.email in ('teste1@entrepaginas.example','teste2@entrepaginas.example') and b.email in ('teste1@entrepaginas.example','teste2@entrepaginas.example') and a.id<>b.id
on conflict do nothing;
update public.reader_profiles set visibility='friends' where user_id in (select id from auth.users where email in ('teste1@entrepaginas.example','teste2@entrepaginas.example'));
