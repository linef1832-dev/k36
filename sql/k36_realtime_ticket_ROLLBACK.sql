-- ถอยกลับ k36_realtime_ticket.sql (ถอยโค้ดเว็บก่อน แล้วค่อยรันไฟล์นี้)
-- บัญชีเงาใน auth.users (k36-<id>@realtime.k36.invalid) ค้างไว้ได้ เข้าอะไรไม่ได้เมื่อไม่มีกฎ k36_rt_read
begin;
set local lock_timeout = '3s';
do $$
declare t text;
begin
  for t in select tablename from pg_policies where schemaname = 'public' and policyname = 'k36_rt_read' loop
    execute format('drop policy k36_rt_read on public.%I', t);
  end loop;
end $$;
drop function if exists k36_private.rt_ok();
drop function if exists public.k36_rt_bind(text, text, integer);
drop function if exists public.k36_rt_identity(text);
drop function if exists public.k36_logout(text);
drop function if exists public.k36_revoke_tokens(text, bigint[]);
alter table public.k36_auth_tokens drop column if exists ua;
drop table if exists k36_private.rt_sessions;
drop table if exists k36_private.rt_accounts;
commit;
