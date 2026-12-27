-- =====================================================================
--  บอทกระจายแชท SaleSmartly — รุ่น 2 (ประหยัด · กันซ้ำ · ส่งต่อเฉพาะคนที่ต้องส่ง)
--  เพิ่มจาก salesmartly_bot.sql · ไม่แตะตารางเดิมของ K36
-- =====================================================================

-- ล็อก: กันรอบตรวจซ้อนกัน และกันแชทเดียวถูกโยน 2 ครั้ง (webhook + รอบตรวจ มาพร้อมกัน)
create table if not exists public.ss_locks (
  name  text primary key,
  until timestamptz not null
);
alter table public.ss_locks enable row level security;

create or replace function public.ss_lock(p_name text, p_sec int)
returns boolean language plpgsql security definer set search_path = public as $$
declare ok boolean := false;
begin
  insert into ss_locks(name, until) values (p_name, now() + make_interval(secs => p_sec))
  on conflict (name) do update set until = excluded.until where ss_locks.until < now()
  returning true into ok;
  return coalesce(ok, false);
end $$;

create or replace function public.ss_unlock(p_name text)
returns void language sql security definer set search_path = public as $$
  delete from ss_locks where name = p_name;
$$;

-- สถานะการตรวจแชทที่ถืออยู่ของแต่ละคน (ตรวจเฉพาะคนที่เว็บที่ดูแลได้ "ลดลง")
create table if not exists public.ss_holds (
  username   text primary key,
  allowed    text[] not null default '{}',   -- เว็บที่ถือแชทได้ตอนนี้
  shift_key  text,                           -- วันทำงาน|กะ ตอนตรวจล่าสุด
  pending    boolean not null default true,  -- ต้องตรวจ/ส่งต่อ
  checked_at timestamptz,
  held       int,                            -- จำนวนแชทที่ถือ ณ ตรวจล่าสุด
  updated_at timestamptz not null default now()
);
alter table public.ss_holds enable row level security;

-- ภาพจำตอนเริ่มพัก: จำนวนข้อความลูกค้าในแต่ละแชท (ถ้าเพิ่มขึ้น = ลูกค้าพิมพ์ใหม่ระหว่างพัก)
create table if not exists public.ss_break_snap (
  session_id  text primary key,
  username    text not null,
  break_start timestamptz not null,
  cmc         int not null default 0,
  at          timestamptz not null default now()
);
create index if not exists ss_break_snap_user on public.ss_break_snap(username);
alter table public.ss_break_snap enable row level security;

-- ลบข้อมูลเก่า (เรียกจากบอทชั่วโมงละครั้ง)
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
end $$;

revoke all on function public.ss_lock(text, int)  from public, anon, authenticated;
revoke all on function public.ss_unlock(text)     from public, anon, authenticated;
revoke all on function public.ss_purge()          from public, anon, authenticated;

insert into public.ss_config(key, value) values
  ('budget_sec', '100'),      -- เวลาสูงสุดต่อรอบตรวจ (วินาที)
  ('parallel', '4'),          -- เรียก SaleSmartly พร้อมกันได้กี่คำขอ
  ('sweep_rr', '2'),          -- ตรวจซ้ำแบบวนกี่คนต่อรอบ (กันหลุด)
  ('away_poll', 'true')       -- ตรวจลูกค้าพิมพ์ใหม่ระหว่างพักด้วยรอบตรวจ (ไม่ต้องใช้ webhook โปรเจกต์)
on conflict (key) do nothing;
update public.ss_config set value = '200' where key = 'max_per_tick' and value::text = '40';
