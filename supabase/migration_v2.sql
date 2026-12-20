-- 第二版升级：在 SQL Editor 整段运行一次即可
-- 昵称改名限制（每 30 天一次）
alter table public.profiles add column if not exists nickname_changed_at timestamptz;

create or replace function public.guard_nickname() returns trigger
language plpgsql as $$
begin
  if new.nickname is distinct from old.nickname then
    if length(trim(new.nickname)) < 1 or length(new.nickname) > 20 then
      raise exception '昵称长度需在 1-20 字之间';
    end if;
    if auth.uid() is not null and old.nickname_changed_at is not null
       and old.nickname_changed_at > now() - interval '30 days' then
      raise exception '昵称每月只能修改一次，下次可修改日期：%',
        to_char(old.nickname_changed_at + interval '30 days', 'YYYY-MM-DD');
    end if;
    new.nickname_changed_at := now();
  else
    new.nickname_changed_at := old.nickname_changed_at;
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_nickname on public.profiles;
create trigger trg_guard_nickname before update on public.profiles
  for each row execute function public.guard_nickname();

-- 帖子新增字段：行业、工种、组、来源、标签
alter table public.posts
  add column if not exists category text,
  add column if not exists job_type text,
  add column if not exists team text,
  add column if not exists source text not null default '个人',
  add column if not exists tags text[] not null default '{}';

alter table public.posts drop constraint if exists posts_source_check;
alter table public.posts add constraint posts_source_check check (source in ('个人','互联网','好友'));

create index if not exists posts_tags_idx on public.posts using gin (tags);

-- 标签库：记住用户创建过的标签及使用次数
create table if not exists public.tags (
  name text primary key,
  use_count int not null default 0,
  created_at timestamptz default now()
);
alter table public.tags enable row level security;
drop policy if exists "tags read" on public.tags;
create policy "tags read" on public.tags for select to authenticated using (true);

create or replace function public.bump_tags() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.tags(name, use_count)
  select t, 1 from unnest(new.tags) as t
  on conflict (name) do update set use_count = public.tags.use_count + 1;
  return new;
end $$;

drop trigger if exists trg_bump_tags on public.posts;
create trigger trg_bump_tags after insert on public.posts
  for each row execute function public.bump_tags();

grant select on public.tags to authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, update on public.profiles to authenticated;
