-- 第四版升级：允许作者编辑自己的帖子
drop policy if exists "posts update" on public.posts;
create policy "posts update" on public.posts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.posts to authenticated;
