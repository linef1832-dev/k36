-- =====================================================================
--  บอทกระจายแชท SaleSmartly (Edge Function: salesmartly-dispatch)
--  ทุกตารางขึ้นต้นด้วย ss_ · เปิด RLS ไม่มี policy = อ่าน/เขียนได้เฉพาะ service role (Edge Function)
--  หน้า K36 "จัดการ SaleSmartly" คุยผ่าน Edge Function เท่านั้น (ส่ง x-k36-token มาตรวจสิทธิ์)
--  ไม่แก้ตารางเดิมของ K36 · อ่านอย่างเดียว: settings (ตารางหน้าที่/กะ), users, leave_requests, break_logs
-- =====================================================================

create table if not exists public.ss_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- ไลน์ / ช่องทางใน SaleSmartly → เว็บใน K36
create table if not exists public.ss_channels (
  channel_id bigint primary key,
  name text,
  channel_type int,
  web text,
  enabled boolean not null default false,
  raw jsonb,
  updated_at timestamptz not null default now()
);

-- สมาชิก SaleSmartly (ดึงจาก get-member-list) · username = ชื่อเล่นตัวพิมพ์ใหญ่ ใช้จับคู่กับ users.username ของ K36
create table if not exists public.ss_members (
  sys_user_id bigint primary key,
  nickname text,
  username text,
  k36_user_id bigint,
  k36_dept text,
  is_bot boolean not null default false,
  member_type int,
  identity_name text,
  online_status int,
  is_del boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists ss_members_username on public.ss_members (username);

-- ยอดรับแชทต่อ วันทำงาน × กะ × เว็บ × คน (ใช้เลือกคนรับน้อยสุด)
create table if not exists public.ss_counts (
  work_date date not null,
  shift text not null,
  web text not null,
  username text not null,
  received int not null default 0,
  last_at timestamptz,
  primary key (work_date, shift, web, username)
);

-- คนล่าสุดที่ได้แชทของ วัน × กะ × เว็บ และได้ติดกันกี่เคส (เพดานรับติดกัน)
create table if not exists public.ss_streak (
  work_date date not null,
  shift text not null,
  web text not null,
  username text,
  n int not null default 0,
  primary key (work_date, shift, web)
);

-- ประวัติการโยนแชท
create table if not exists public.ss_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  session_id text,
  chat_user_id text,
  channel_id bigint,
  web text,
  work_date date,
  shift text,
  from_sys bigint,
  from_name text,
  to_sys bigint,
  to_name text,
  tier text,
  reason text,
  ok boolean,
  dry_run boolean not null default false,
  error text
);
create index if not exists ss_log_at on public.ss_log (at desc);
create index if not exists ss_log_session on public.ss_log (session_id);

-- เหตุการณ์: offline_on_duty (ออฟไลน์ผิดเวลา) · waiting (แชทค้างที่บอท / ไม่มีคนรับ) · bot_error
create table if not exists public.ss_events (
  id bigserial primary key,
  kind text not null,
  key text not null,
  username text,
  web text,
  detail jsonb,
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists ss_events_open on public.ss_events (kind, key) where ended_at is null;
create index if not exists ss_events_started on public.ss_events (started_at desc);

-- webhook ล่าสุด (ไว้ตรวจปัญหา · เก็บแค่ 7 วัน)
create table if not exists public.ss_inbox (
  id bigserial primary key,
  at timestamptz not null default now(),
  src text,
  body jsonb
);
create index if not exists ss_inbox_at on public.ss_inbox (at desc);

alter table public.ss_config enable row level security;
alter table public.ss_channels enable row level security;
alter table public.ss_members enable row level security;
alter table public.ss_counts enable row level security;
alter table public.ss_streak enable row level security;
alter table public.ss_log enable row level security;
alter table public.ss_events enable row level security;
alter table public.ss_inbox enable row level security;

-- นับยอดรับ + เพดานรับติดกัน แบบ atomic
create or replace function public.ss_bump(p_date date, p_shift text, p_web text, p_user text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  insert into public.ss_counts (work_date, shift, web, username, received, last_at)
  values (p_date, p_shift, p_web, p_user, 1, now())
  on conflict (work_date, shift, web, username)
  do update set received = public.ss_counts.received + 1, last_at = now();

  insert into public.ss_streak (work_date, shift, web, username, n)
  values (p_date, p_shift, p_web, p_user, 1)
  on conflict (work_date, shift, web)
  do update set n = case when public.ss_streak.username = excluded.username then public.ss_streak.n + 1 else 1 end,
                username = excluded.username;
end;
$$;
revoke all on function public.ss_bump(date, text, text, text) from public, anon, authenticated;

-- ค่าเริ่มต้น (ปิดอยู่ · โหมดทดสอบ)
insert into public.ss_config (key, value) values
  ('enabled', 'false'),
  ('mode', '"test"'),
  ('test_users', '["ROMAN","ENGENE","GALE"]'),
  ('project_id', '"g27v3xn"'),
  ('api_base', '"https://developer.salesmartly.com"'),
  ('bot_nickname', '"บอทกระจายแชท"'),
  ('burst_max', '2'),
  ('shifts', '["กะเช้า","กะดึก"]'),
  ('dispatch_depts', '["AM","AMQL"]'),
  ('leave_codes', '["X","KL","PN","KP","TX"]'),
  ('handover', 'true'),
  ('max_per_tick', '40')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- งานตั้งเวลา: เรียกบอททุก 1 นาที (รหัส cron เก็บใน k36_secrets.ss_cron_secret · สร้างด้วย gen_random_bytes)
--   insert into public.k36_secrets (key, value, updated_by) values ('ss_cron_secret', encode(gen_random_bytes(24),'hex'), 'setup') on conflict (key) do nothing;
-- ---------------------------------------------------------------------
-- select cron.schedule('salesmartly-dispatch-tick', '* * * * *', $$
--   select net.http_post(
--     url := 'https://evuzlihhbicmuvpjwwln.supabase.co/functions/v1/salesmartly-dispatch?a=tick',
--     headers := jsonb_build_object('Content-Type','application/json','x-ss-cron',(select value from public.k36_secrets where key='ss_cron_secret')),
--     body := '{}'::jsonb, timeout_milliseconds := 55000);
-- $$);
