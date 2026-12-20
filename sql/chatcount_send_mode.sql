-- 📊 นับแชท: เลือกได้ว่าจะส่งสรุปเข้า Telegram เป็น รูป / รูป+ข้อความ / ข้อความ
-- image      = รูปสรุปอย่างเดียว (ค่าเริ่มต้น)
-- image_text = รูป + ข้อความเดิมใต้รูป
-- text       = ข้อความแบบเดิม
-- ตั้งที่รอบเวลา (chatcount_schedules) แล้วคัดลอกลงรอบที่สร้างแต่ละวัน (chatcount_rounds)
alter table public.chatcount_schedules
  add column if not exists send_mode text not null default 'image'
  check (send_mode in ('image', 'image_text', 'text'));

alter table public.chatcount_rounds
  add column if not exists send_mode text not null default 'image'
  check (send_mode in ('image', 'image_text', 'text'));
