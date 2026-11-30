-- สถานะส่วนเสริม Chrome "นับแชท" รายเครื่อง (AP96) — ส่วนเสริม ≥3.6.1 ส่งทุก 60 วิ ขณะเปิด chat.line.biz
-- เว็บ K36 หน้า นับแชท → แท็บ อ่านไม่ตอบ → กล่อง "สถานะส่วนเสริม" ใช้ดูว่าใครยังไม่อัปเดต / ยังไม่ได้ล็อกอิน / BIZ Checker ปิดอยู่
-- รันครั้งเดียวใน Supabase → SQL Editor

create table if not exists public.oa_ext_status (
  machine_id   text primary key,                     -- รหัสสุ่มต่อ Chrome โปรไฟล์ (เก็บใน chrome.storage ของส่วนเสริม)
  username     text,                                 -- ชื่อที่ส่วนเสริมใช้เขียนข้อมูล (null = ยังไม่มีชื่อ = เขียนอะไรไม่ได้)
  name_source  text,                                 -- bizchecker = ได้ชื่อจากแอป BIZ Checker · login = ล็อกอินในส่วนเสริมเอง · null = ไม่มี
  version      text,                                 -- เวอร์ชันส่วนเสริม
  app_ok       boolean,                              -- BIZ Checker ตอบ /oa-ping ไหม (เปิดอยู่ + ล็อกอิน)
  oa_name      text,                                 -- ไลน์ OA ที่เปิดอยู่ล่าสุด
  ua           text,                                 -- เบราว์เซอร์
  last_seen    timestamptz not null default now()
);
create index if not exists oa_ext_status_seen_idx on public.oa_ext_status (last_seen desc);

alter table public.oa_ext_status enable row level security;
drop policy if exists "oa_ext_status_anon_all" on public.oa_ext_status;
create policy "oa_ext_status_anon_all" on public.oa_ext_status
  for all to anon using (true) with check (true);

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'oa_ext_status')
  then alter publication supabase_realtime add table public.oa_ext_status; end if;
end $$;

-- ประกาศเวอร์ชันล่าสุด (ทำทุกครั้งที่ออกเวอร์ชันใหม่ — แก้เลขแล้วรันซ้ำได้)
-- ทุกเครื่องที่เก่ากว่าจะเห็นแถบเตือนใน LINE ภายใน 1 นาที · กล่องสถานะใน K36 ใช้เลขนี้เทียบ
insert into public.settings (key, value) values ('oa_ext_latest', '3.6.1')
  on conflict (key) do update set value = excluded.value;
