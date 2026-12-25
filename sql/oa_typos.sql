-- ตาราง "คำผิด" สำหรับหน้า นับแชท LINE OA (แท็บ คำผิด)
-- รันครั้งเดียวใน Supabase → SQL Editor
-- เขียนโดยส่วนเสริม Chrome "นับแชท" ≥3.6.0 (ใช้ anon key เดียวกับเว็บ K36) · อ่านโดยเว็บ K36
-- 1 แถว = 1 ข้อความที่พนักงานส่งออกไปทั้งที่ยังมีคำผิดชัดๆ (ทั้งข้อความ + รายการคำผิด)
-- ไม่เปิด realtime (หน้าเว็บโหลดเองตอนเปิดแท็บ + ทุก 1 นาที) → ไม่เพิ่มค่า Realtime Messages

create table if not exists public.oa_typos (
  id          bigserial primary key,
  work_date   date        not null,                -- วันทำงาน (ตัด 08:00) ของเวลาที่ส่ง
  user_id     text,                                -- users.id ของคนส่ง (อาจว่างถ้าได้ชื่อมาจาก BIZ Checker)
  username    text        not null,                -- ชื่อพนักงานที่ส่ง
  oa_id       text        not null,                -- รหัส OA จาก URL chat.line.biz
  oa_name     text        default '',
  chat_id     text        not null,                -- รหัสแชท/ลูกค้า จาก URL
  chat_name   text        default '',
  message     text        not null,                -- ข้อความที่ส่งออกไป (ตัดที่ 2000 ตัวอักษร)
  typos       jsonb       not null default '[]',   -- [{word, fix, kind, start, end}] ตำแหน่งในข้อความ
  sent_at     timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

create index if not exists oa_typos_date_idx on public.oa_typos (work_date, sent_at desc);
create index if not exists oa_typos_user_idx on public.oa_typos (username, work_date);

alter table public.oa_typos enable row level security;

-- เว็บ K36 และส่วนเสริมใช้ anon key → ต้องเปิดให้ anon อ่าน/เขียนได้ (เหมือนตาราง oa_views / oa_replies)
drop policy if exists "oa_typos_anon_all" on public.oa_typos;
create policy "oa_typos_anon_all" on public.oa_typos
  for all to anon using (true) with check (true);

-- (ไม่บังคับ) ลบของเก่ากว่า 90 วัน — รันเองเป็นครั้งคราว
-- delete from public.oa_typos where work_date < current_date - 90;
