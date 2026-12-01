-- เก็บแผนก/กะ ณ เวลาที่กดเรียก (ประวัติจะไม่เปลี่ยนตามเมื่อพนักงานย้ายกะ/แผนก)
-- รันครั้งเดียวใน Supabase SQL Editor · ถ้ายังไม่รัน หน้ากระดิ่งจะบันทึกแบบเดิมอัตโนมัติ
alter table public.bell_history add column if not exists department text;
alter table public.bell_history add column if not exists shift text;
notify pgrst, 'reload schema';
