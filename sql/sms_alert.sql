-- ระบบแจ้งเหตุทาง SMS (ไฟดับ / เน็ตล่ม) — พนักงานส่ง SMS หรือโทรเข้าเบอร์ Twilio แล้วระบบส่งต่อเข้า Telegram
-- รันครั้งเดียวใน Supabase → SQL Editor
-- เขียนโดย Edge Function "sms-alert" (service role) · อ่าน/จัดการโดยเว็บ K36 (anon key)

-- 1) เบอร์พนักงาน: ใช้จับคู่เบอร์ที่ส่งมา → ชื่อพนักงาน
create table if not exists public.sms_alert_contacts (
  id          bigserial primary key,
  username    text        not null,                 -- users.username
  phone       text        not null unique,          -- รูปแบบ E.164 เช่น +639171234567
  note        text        default '',
  active      boolean     not null default true,    -- ปิด = ไม่รับแจ้งจากเบอร์นี้
  created_by  text,
  created_at  timestamptz not null default now()
);

create index if not exists sms_alert_contacts_user_idx on public.sms_alert_contacts (username);

-- 2) ประวัติการแจ้ง
create table if not exists public.sms_alert_logs (
  id          bigserial primary key,
  kind        text        not null default 'sms',   -- sms | call
  from_phone  text        not null,
  to_phone    text,
  username    text,                                 -- ชื่อที่จับคู่ได้ (null = เบอร์ไม่รู้จัก)
  body        text        default '',               -- ข้อความ SMS (โทร = ว่าง)
  event       text        default '',               -- หมวดที่ตีความได้ เช่น ไฟดับ / เน็ตล่ม / กลับมาแล้ว / อื่นๆ
  tg_sent     boolean     not null default false,   -- ส่งเข้า Telegram สำเร็จหรือไม่
  tg_error    text,
  ack_by      text,                                 -- หัวหน้าที่กด "รับทราบ"
  ack_at      timestamptz,
  provider_id text,                                 -- MessageSid / CallSid ของ Twilio (กันซ้ำ)
  raw         jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists sms_alert_logs_created_idx on public.sms_alert_logs (created_at desc);
create index if not exists sms_alert_logs_user_idx    on public.sms_alert_logs (username);
create unique index if not exists sms_alert_logs_provider_idx on public.sms_alert_logs (provider_id) where provider_id is not null;

alter table public.sms_alert_contacts enable row level security;
alter table public.sms_alert_logs     enable row level security;

-- เว็บ K36 ใช้ anon key → เปิดให้ anon อ่าน/เขียน (เหมือนตารางอื่นของระบบ)
drop policy if exists "sms_alert_contacts_anon_all" on public.sms_alert_contacts;
create policy "sms_alert_contacts_anon_all" on public.sms_alert_contacts
  for all to anon using (true) with check (true);

drop policy if exists "sms_alert_logs_anon_all" on public.sms_alert_logs;
create policy "sms_alert_logs_anon_all" on public.sms_alert_logs
  for all to anon using (true) with check (true);

-- Realtime ให้หน้าเว็บเด้งทันทีเมื่อมีแจ้งใหม่
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sms_alert_logs'
  ) then
    alter publication supabase_realtime add table public.sms_alert_logs;
  end if;
end $$;

-- 3) ค่าตั้งต้นของระบบ (เก็บใน settings.key = 'sms_alert_config' เป็น JSON)
-- {
--   "enabled": true,                 เปิด/ปิดระบบทั้งหมด (ปิด = ไม่บันทึก ไม่ส่ง Telegram)
--   "tg_token": "123:ABC",           Telegram bot token
--   "tg_chat_id": "-100123",         chat id ที่จะให้เด้ง
--   "twilio_number": "+63...",       เบอร์ Twilio ที่พนักงานส่งเข้ามา (แสดงในหน้าเว็บ)
--   "accept_unknown": false,         รับแจ้งจากเบอร์ที่ไม่ได้ลงทะเบียนหรือไม่
--   "keywords": [{"event":"ไฟดับ","match":["ไฟดับ","power","pwr","1"]}, ...]
-- }
insert into public.settings (key, value)
values ('sms_alert_config', '{"enabled":false,"tg_token":"","tg_chat_id":"","twilio_number":"","accept_unknown":false,"keywords":[{"event":"ไฟดับ","match":["ไฟดับ","power","pwr","1"]},{"event":"เน็ตล่ม","match":["เน็ตล่ม","เน็ตหลุด","net","internet","2"]},{"event":"กลับมาแล้ว","match":["กลับมาแล้ว","กลับมา","ok","back","3"]}]}')
on conflict (key) do nothing;
