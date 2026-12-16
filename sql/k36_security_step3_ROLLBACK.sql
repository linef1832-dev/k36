alter table public.user_passwords disable row level security;
drop policy if exists lcp_auth_select on public.user_passwords;
drop policy if exists lcp_auth_write on public.user_passwords;
create policy lcp_auth_select on public.user_passwords for select to anon, authenticated using (true);
create policy lcp_auth_write on public.user_passwords for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on table public.user_passwords to anon;
grant all on table public.user_passwords to authenticated;
