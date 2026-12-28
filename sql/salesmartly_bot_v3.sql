-- =====================================================================
--  บอทกระจายแชท SaleSmartly — รุ่น 3 (28 ธ.ค. 2026)
--  กดพักแล้วแชทที่ยังไม่ได้ตอบถูกโยน: ย้ายยอด · จดไว้ดึงคืนตอนกลับ · แจ้ง BOTLINK (Discord)
--  ไม่แตะตารางเดิมของ K36
-- =====================================================================

-- แชทที่ถูกโยนออกตอนพัก (ยังไม่ได้ตอบ) → ใช้แจ้ง BOTLINK + ดึงคืนตอนคนเดิมกลับมา
create table if not exists public.ss_moved (
  id          bigserial primary key,
  session_id  text not null,
  chat_user_id text,
  channel_id  bigint,
  web         text not null,
  work_date   date,
  shift       text,
  from_user   text not null,
  to_user     text not null,
  break_start timestamptz,
  reason      text not null default 'away_unanswered',
  status      text not null default 'moved',      -- moved / returned / kept / gone
  noticed     boolean not null default false,
  at          timestamptz not null default now()
);
create index if not exists ss_moved_open on public.ss_moved(work_date, shift, status);
create index if not exists ss_moved_from on public.ss_moved(from_user, break_start);
alter table public.ss_moved enable row level security;

-- ข้อความที่ให้ BOTLINK ไปตอบใต้ข้อความ "ไป..." ของคนที่กดพัก
create table if not exists public.ss_break_notice (
  id          bigserial primary key,
  staff_name  text not null,
  break_start timestamptz,
  text        text not null,
  created_at  timestamptz not null default now(),
  taken_at    timestamptz
);
alter table public.ss_break_notice enable row level security;

-- ลดยอดรับ 1 (ไม่ต่ำกว่า 0) — ใช้ตอนย้ายยอดจากคนพักไปคนรับ / ดึงคืน
create or replace function public.ss_count_dec(p_date date, p_shift text, p_web text, p_user text)
returns void language sql security definer set search_path = public as $$
  update ss_counts set received = greatest(received - 1, 0)
  where work_date = p_date and shift = p_shift and web = p_web and username = p_user;
$$;
revoke all on function public.ss_count_dec(date, text, text, text) from public, anon, authenticated;

-- BOTLINK เรียกทุก ~15 วิ: รับข้อความที่ยังไม่ได้ส่ง (สูงสุด 20) แล้วทำเครื่องหมายว่ารับไปแล้ว
create or replace function public.botlink_take_ss_notices()
returns json language plpgsql security definer set search_path = public as $$
declare r json;
begin
  with t as (
    select id from ss_break_notice
    where taken_at is null and created_at > now() - interval '30 minutes'
    order by id limit 20 for update skip locked
  ), u as (
    update ss_break_notice n set taken_at = now() from t where n.id = t.id
    returning n.id, n.staff_name, n.text, n.break_start
  )
  select coalesce(json_agg(u order by u.id), '[]'::json) into r from u;
  return r;
end $$;
revoke all on function public.botlink_take_ss_notices() from public;
grant execute on function public.botlink_take_ss_notices() to anon, authenticated, service_role;

-- ลบข้อมูลเก่า (เพิ่ม 2 ตารางใหม่)
create or replace function public.ss_purge()
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from ss_log    where at < now() - interval '90 days';
  delete from ss_events where ended_at is not null and ended_at < now() - interval '30 days';
  delete from ss_inbox  where at < now() - interval '2 days';
  delete from ss_counts where work_date < current_date - 60;
  delete from ss_streak where work_date < current_date - 60;
  delete from ss_break_snap where at < now() - interval '1 day';
  delete from ss_locks  where until < now() - interval '1 hour';
  delete from ss_moved  where at < now() - interval '7 days';
  delete from ss_break_notice where created_at < now() - interval '2 days';
end $$;
revoke all on function public.ss_purge() from public, anon, authenticated;

insert into public.ss_config(key, value) values
  ('support_ratio', '2'),
  ('break_unanswered', '{"ปวดหนัก":0,"กินข้าว":0,"ปวดน้อย":3}'),
  ('break_unanswered_on', 'false'),
  ('break_notice_on', 'true'),
  ('pullback_on', 'true')
on conflict (key) do nothing;
