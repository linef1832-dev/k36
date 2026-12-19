-- ============================================================================
-- ปรับยอดเข้าบริษัท (เลขอ้างอิง BD… / MKD… จากกลุ่ม Telegram ของแต่ละเว็บ)
--   บอท botlink ดักเลขจากกลุ่มที่ตั้งไว้ → บันทึก adjust_refs
--   K36 หน้า "ปรับยอดเข้าบริษัท" → ตรวจสอบแล้ว / มอบหมายงาน
--   มอบหมายงาน → บอทหาคนว่างที่ดูแลเว็บนั้น แล้วส่งเข้าห้อง Discord ที่คนนั้นอยู่
-- รันซ้ำได้ (idempotent) · ไม่แตะตารางเดิม
-- ============================================================================

-- กลุ่ม Telegram ของแต่ละเว็บ (เว็บละหลายกลุ่ม) — ชื่อเว็บมาจาก ตั้งค่าระบบ → รายการเว็บ
create table if not exists public.adjust_groups (
  id          bigserial primary key,
  web         text not null,
  chat_id     text not null,                 -- เก็บแบบที่ผู้ใช้กรอก (-100… หรือเลขล้วน) · บอท normalize เอง
  name        text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index if not exists adjust_groups_chat_uq on public.adjust_groups (chat_id);
-- kind: source = กลุ่มต้นทาง (ดักเลข) · dest = กลุ่มปลายทาง (Forward เลขไปทำรายการ → นับว่าดำเนินการแล้ว)
alter table public.adjust_groups add column if not exists kind text not null default 'source';

-- เลขที่บอทเก็บได้ (ข้อความเก็บถาวร · รูปลบเองเมื่อครบ 7 วัน)
create table if not exists public.adjust_refs (
  id                  bigserial primary key,
  ref                 text not null,          -- เลข เช่น BD20261218172345mI4Pf
  prefix              text,                   -- ตัวขึ้นต้นที่จับได้ (BD / MKD / …)
  web                 text,
  chat_id             text not null,          -- normalize แล้ว (เลขล้วน ไม่มี -100)
  message_id          bigint not null,
  group_name          text,
  sender_name         text,
  sender_tg_id        text,
  text                text,                   -- ข้อความเต็ม (ไว้ดูประกอบ)
  order_no            text,                   -- เลขออเดอร์ ถ้าในข้อความมี (商户订单号 / 订单号 / Order ID)
  msg_link            text,                   -- https://t.me/c/<chat>/<msg> (กดแล้วเด้งไปข้อความ)
  msg_time            timestamptz,
  image_path          text,                   -- path ใน storage bucket adjust-images
  image_url           text,
  image_expired       boolean not null default false,
  -- สถานะ: pending รอตรวจ · checked ตรวจสอบแล้ว · assign มอบหมายแล้ว รอบอทส่ง · waiting รอคนว่าง · assigned มอบหมายแล้ว
  status              text not null default 'pending',
  checked_by          text,
  checked_at          timestamptz,
  assign_by           text,                   -- ใครกดมอบหมาย
  assign_at           timestamptz,
  assign_to           text,                   -- discord_id ที่เลือกเอง (ว่าง = ให้บอทหาคนว่าง)
  assigned_to         text,                   -- discord_id ที่บอทส่งให้จริง
  assigned_name       text,
  assigned_channel_id text,
  assigned_message_id text,
  assigned_at         timestamptz,
  assign_note         text,                   -- เหตุผลที่ยังส่งไม่ได้ (เช่น ไม่มีคนว่าง)
  edited              boolean not null default false,
  edited_from         text,                   -- เลขก่อนแก้ไข
  edited_after        text,                   -- แก้หลังสถานะไหน (checked / assigned) · null = แก้ตอนรอตรวจ
  edited_at           timestamptz,
  deleted             boolean not null default false,
  deleted_at          timestamptz,
  last_reminded_at    timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
-- ✅ ดำเนินการแล้ว = เลขถูก Forward เข้ากลุ่มปลายทาง (status = done)
alter table public.adjust_refs add column if not exists done_at         timestamptz;
alter table public.adjust_refs add column if not exists done_by         text;      -- คนที่ Forward
alter table public.adjust_refs add column if not exists done_link       text;      -- ลิงก์ข้อความในกลุ่มปลายทาง
alter table public.adjust_refs add column if not exists done_chat_id    text;
alter table public.adjust_refs add column if not exists done_message_id bigint;
alter table public.adjust_refs add column if not exists done_web        text;      -- เว็บของกลุ่มปลายทาง (ไม่ตรงกับเว็บของเลข = ส่งผิดเว็บ)
-- ส่งผิดกลุ่ม (Forward ไปกลุ่มปลายทางของเว็บอื่น) → ไม่นับว่าดำเนินการ แค่จดไว้
alter table public.adjust_refs add column if not exists wrong_web  text;
alter table public.adjust_refs add column if not exists wrong_by   text;
alter table public.adjust_refs add column if not exists wrong_link text;
alter table public.adjust_refs add column if not exists wrong_at   timestamptz;
alter table public.adjust_refs add column if not exists wrong_chat_id    text;
alter table public.adjust_refs add column if not exists wrong_message_id bigint;
alter table public.adjust_refs add column if not exists wrong_deleted_at timestamptz;   -- ข้อความที่ส่งผิดถูกลบ (เก็บประวัติไว้)
alter table public.adjust_refs add column if not exists notice_message_ids text;    -- ข้อความแจ้งใน Discord ของเลขนี้ (ช่อง:ข้อความ,...) ลบทิ้งเมื่องานจบ
create unique index if not exists adjust_refs_ref_uq on public.adjust_refs (ref);

-- เลขที่เห็นในกลุ่มปลายทาง (เก็บแยก — เผื่อ Forward ไปก่อนที่บอทจะเห็นในกลุ่มต้นทาง / ข้อความถูกลบทีหลัง)
create table if not exists public.adjust_dest_seen (
  id           bigserial primary key,
  ref          text not null,
  web          text,
  chat_id      text not null,
  message_id   bigint not null,
  sender_name  text,
  msg_link     text,
  seen_at      timestamptz,
  deleted      boolean not null default false,
  created_at   timestamptz not null default now()
);
create unique index if not exists adjust_dest_seen_uq on public.adjust_dest_seen (chat_id, message_id, ref);
create index if not exists adjust_dest_seen_ref_idx on public.adjust_dest_seen (ref);
alter table public.adjust_dest_seen disable row level security;
create index if not exists adjust_refs_msg_idx on public.adjust_refs (chat_id, message_id);
create index if not exists adjust_refs_status_idx on public.adjust_refs (status);
create index if not exists adjust_refs_time_idx on public.adjust_refs (msg_time desc);

create or replace function public.adjust_refs_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists adjust_refs_touch on public.adjust_refs;
create trigger adjust_refs_touch before update on public.adjust_refs
  for each row execute function public.adjust_refs_touch();

-- ตัวขึ้นต้นของเลข (ตั้งได้ในหน้า) — เก็บใน settings แบบเดียวกับค่าอื่นของ K36
insert into public.settings (key, value) values ('adjust_prefixes', '["BD","MKD"]')
on conflict (key) do nothing;

-- สิทธิ์ตาราง: แบบเดียวกับตารางนับแชท (หน้าเว็บ + บอทใช้ key เดียวกัน)
alter table public.adjust_groups disable row level security;
alter table public.adjust_refs   disable row level security;

-- Realtime ให้หน้าเว็บอัปเดตสด
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='adjust_refs') then
    alter publication supabase_realtime add table public.adjust_refs;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='adjust_groups') then
    alter publication supabase_realtime add table public.adjust_groups;
  end if;
end $$;

-- ที่เก็บรูป (สาธารณะแบบเดียวกับ slips · ชื่อไฟล์สุ่ม เดาไม่ได้)
insert into storage.buckets (id, name, public) values ('adjust-images', 'adjust-images', true)
on conflict (id) do nothing;
drop policy if exists "adjust images read"   on storage.objects;
drop policy if exists "adjust images upload" on storage.objects;
drop policy if exists "adjust images delete" on storage.objects;
create policy "adjust images read"   on storage.objects for select using (bucket_id = 'adjust-images');
create policy "adjust images upload" on storage.objects for insert with check (bucket_id = 'adjust-images');
create policy "adjust images delete" on storage.objects for delete using (bucket_id = 'adjust-images');
