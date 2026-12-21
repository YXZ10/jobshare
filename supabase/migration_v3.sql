-- 第三版升级：在 SQL Editor 整段运行一次（需先运行过 schema.sql 和 migration_v2.sql）

-- 1) 私密用户信息：邮箱、毕业时间，仅本人和管理员可读
create table if not exists public.user_private (
  id uuid primary key references public.profiles(id) on delete cascade,
  email text,
  bachelor_grad text,
  master_grad text
);
alter table public.user_private enable row level security;
drop policy if exists "private read" on public.user_private;
create policy "private read" on public.user_private for select to authenticated
  using (id = auth.uid() or public.is_admin());
grant select on public.user_private to authenticated;

-- 老账号补上邮箱
insert into public.user_private(id, email)
select p.id, u.email from public.profiles p join auth.users u on u.id = p.id
on conflict (id) do nothing;

-- 2) 注册：校验毕业时间 + 自动确认邮箱 + 邀请码
create or replace function public.consume_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c text := upper(trim(coalesce(new.raw_user_meta_data->>'invite_code','')));
  b text := trim(coalesce(new.raw_user_meta_data->>'bachelor_grad',''));
  m text := trim(coalesce(new.raw_user_meta_data->>'master_grad',''));
begin
  if b !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception '请填写本科毕业时间（格式 2027-06）'; end if;
  if m <> '' and m !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception '硕士毕业时间格式不正确'; end if;
  update public.invite_codes set used_by = new.id, used_at = now()
   where code = c and used_by is null;
  if not found then raise exception '邀请码无效或已被使用'; end if;
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;

create or replace function public.create_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, nickname)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'nickname',''), split_part(new.email,'@',1)));
  insert into public.user_private(id, email, bachelor_grad, master_grad)
  values (new.id, new.email,
          nullif(trim(new.raw_user_meta_data->>'bachelor_grad'),''),
          nullif(trim(new.raw_user_meta_data->>'master_grad'),''));
  return new;
end $$;

-- 3) 帖子可见性：public 公开 / private 仅自己（管理员可见以便管理）
alter table public.posts add column if not exists visibility text not null default 'public';
alter table public.posts drop constraint if exists posts_visibility_check;
alter table public.posts add constraint posts_visibility_check check (visibility in ('public','private'));

drop policy if exists "posts read" on public.posts;
create policy "posts read" on public.posts for select to authenticated
  using (visibility = 'public' or user_id = auth.uid() or public.is_admin());

-- 评论、点赞跟随帖子可见性
drop policy if exists "comments read" on public.comments;
create policy "comments read" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
drop policy if exists "likes read" on public.likes;
create policy "likes read" on public.likes for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));

-- 4) 管理员查看所有用户
create or replace function public.admin_list_users()
returns table(id uuid, email text, nickname text, bachelor_grad text, master_grad text,
              is_admin boolean, created_at timestamptz, post_count bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '无权限'; end if;
  return query
    select p.id, up.email, p.nickname, up.bachelor_grad, up.master_grad, p.is_admin, p.created_at,
           (select count(*) from public.posts x where x.user_id = p.id)
    from public.profiles p left join public.user_private up on up.id = p.id
    order by p.created_at desc;
end $$;
grant execute on function public.admin_list_users() to authenticated;
