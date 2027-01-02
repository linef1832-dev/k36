-- v22 บอท SaleSmartly: รายงานแชทหลุด · นับยอดแชทที่คนโยนกันเอง (+1 เมื่อตอบ ครั้งเดียวต่อแชท) · 2 ม.ค. 2027
-- แชทหลุด = แชทที่ปิดแล้ว และข้อความสุดท้ายเป็นของลูกค้า (เก็บเฉพาะแชทหลุด · ลบเองหลัง 7 วัน)
create table if not exists public.ss_lost (
  id bigserial primary key,
  session_id text not null unique,
  chat_user_id text not null,
  channel_id bigint,
  web text,
  cust_name text,
  holder text,            -- คนถือแชทตอนปิด
  closer text,            -- คนกดปิด (ระบบ = ปิดเอง)
  closed_at timestamptz not null,
  last_msg text,          -- ข้อความสุดท้ายของลูกค้า
  last_at timestamptz,
  note text,              -- เช่น ลูกค้าทักใหม่ ยังไม่มีคนตอบ
  work_date date,         -- กะของเวลาที่ปิด
  shift text,
  reported_at timestamptz,-- เวลาที่เข้ารายงาน (null = รอรายงานรอบถัดไป)
  report_key text,        -- วันที่|กะ ของรายงาน
  checked_at timestamptz, -- ตรวจซ้ำล่าสุดตอนทำรายงาน
  at timestamptz not null default now()
);
create index if not exists ss_lost_cust on public.ss_lost (chat_user_id);
create index if not exists ss_lost_closed on public.ss_lost (closed_at);
create index if not exists ss_lost_unrep on public.ss_lost (reported_at) where reported_at is null;
alter table public.ss_lost enable row level security;   -- อ่าน/เขียนผ่าน Edge Function (service role) เท่านั้น
revoke all on public.ss_lost from anon, authenticated;

-- ได้ +1 จากการโยนครั้งนี้ไหม (กัน +1 ซ้ำเมื่อแชทเด้งกลับมาหาคนเดิม) · แถวเก่า = null (บอทเดาจากเหตุผล)
alter table public.ss_log add column if not exists plus smallint;

insert into public.ss_config(key, value) values ('lost_report', 'true'::jsonb), ('lost_report_min', '10'::jsonb), ('reconcile', 'true'::jsonb)
on conflict (key) do nothing;

create or replace function public.ss_purge()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
  delete from ss_credit where at < now() - interval '7 days' and status <> 'pending';
  delete from ss_lost   where closed_at < now() - interval '7 days';
end $function$;
