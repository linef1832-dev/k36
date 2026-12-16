revoke all on table public.user_passwords from anon, authenticated;
drop policy if exists lcp_auth_select on public.user_passwords;
drop policy if exists lcp_auth_write on public.user_passwords;
alter table public.user_passwords enable row level security;
