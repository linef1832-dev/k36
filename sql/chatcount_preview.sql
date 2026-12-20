-- 📊 นับแชท: รูปตัวอย่างล่าสุดในหน้าแก้ไขรอบเวลา
-- บอทวาดใหม่เมื่อรายชื่อเว็บ/จุดสี/วัน เปลี่ยน แล้วเขียนทับ → ตารางนี้มีแค่ 2 แถวเสมอ (full, partial)
-- ไม่มีรูปรายงานจริงหรือตัวเลขจริงเก็บที่นี่ (ตัวเลขในรูปเป็นเลขสมมติ)
create table if not exists public.chatcount_preview (
  mode text primary key check (mode in ('full', 'partial')),   -- full = ตอบครบ · partial = ส่งเท่าที่มี
  image text not null,                                          -- data:image/jpeg;base64,...
  updated_at timestamptz not null default now()
);
