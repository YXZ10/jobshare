-- 在 Supabase 控制台 -> SQL Editor 中整段运行
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  is_admin boolean not null default false,
  created_at timestamptz default now()
);

create table public.invite_codes (
  code text primary key,
  created_by uuid,
  used_by uuid,
  used_at timestamptz,
  created_at timestamptz default now()
);

create table public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  company text not null,
  title text not null,
  content text not null,
  images text[] not null default '{}',
  created_at timestamptz default now()
);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  created_at timestamptz default now()
);

create table public.likes (
  post_id bigint references public.posts(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);

create table public.favorites (
  post_id bigint references public.posts(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);

create or replace function public.is_admin() returns boolean
language sql security definer set search_path = public stable as
$$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;

-- 注册前校验并消耗邀请码（无效则注册失败）
create or replace function public.consume_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text := upper(trim(coalesce(new.raw_user_meta_data->>'invite_code','')));
begin
  update public.invite_codes set used_by = new.id, used_at = now()
   where code = c and used_by is null;
  if not found then raise exception '邀请码无效或已被使用'; end if;
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now()); -- 免邮箱确认
  return new;
end $$;

create trigger trg_consume_invite before insert on auth.users
  for each row execute function public.consume_invite();

create or replace function public.create_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, nickname)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'nickname',''), split_part(new.email,'@',1)));
  return new;
end $$;

create trigger trg_create_profile after insert on auth.users
  for each row execute function public.create_profile();

-- 管理员批量生成邀请码
create or replace function public.create_invite_codes(n int) returns text[]
language plpgsql security definer set search_path = public as $$
declare res text[] := '{}'; c text;
begin
  if not public.is_admin() then raise exception '无权限'; end if;
  for i in 1..least(n,50) loop
    c := upper(substr(md5(random()::text || clock_timestamp()::text),1,10));
    insert into public.invite_codes(code, created_by) values (c, auth.uid());
    res := res || c;
  end loop;
  return res;
end $$;

-- RLS
alter table public.profiles enable row level security;
alter table public.invite_codes enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.likes enable row level security;
alter table public.favorites enable row level security;

create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and is_admin = (select is_admin from public.profiles where id = auth.uid()));

create policy "invite admin read" on public.invite_codes for select to authenticated using (public.is_admin());

create policy "posts read" on public.posts for select to authenticated using (true);
create policy "posts insert" on public.posts for insert to authenticated with check (user_id = auth.uid());
create policy "posts delete" on public.posts for delete to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "comments read" on public.comments for select to authenticated using (true);
create policy "comments insert" on public.comments for insert to authenticated with check (user_id = auth.uid());
create policy "comments delete" on public.comments for delete to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "likes read" on public.likes for select to authenticated using (true);
create policy "likes insert" on public.likes for insert to authenticated with check (user_id = auth.uid());
create policy "likes delete" on public.likes for delete to authenticated using (user_id = auth.uid());

create policy "fav read own" on public.favorites for select to authenticated using (user_id = auth.uid());
create policy "fav insert" on public.favorites for insert to authenticated with check (user_id = auth.uid());
create policy "fav delete" on public.favorites for delete to authenticated using (user_id = auth.uid());

-- 图片存储桶
insert into storage.buckets (id, name, public) values ('post-images','post-images', true)
  on conflict do nothing;
create policy "img read" on storage.objects for select using (bucket_id = 'post-images');
create policy "img upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "img delete" on storage.objects for delete to authenticated
  using (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- 注册第一个账号需要一个初始邀请码，运行下面这行（可改码），
-- 注册后再把自己设为管理员：
--   update public.profiles set is_admin = true where nickname = '你的昵称';
insert into public.invite_codes(code) values ('FIRST-ADMIN');

-- 表权限（新版 Supabase 不再自动授权）
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.invite_codes from authenticated;
grant select on public.invite_codes to authenticated;
grant execute on function public.create_invite_codes(int) to authenticated;
grant execute on function public.is_admin() to authenticated;
