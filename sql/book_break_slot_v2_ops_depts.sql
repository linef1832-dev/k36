-- แก้ book_break_slot_v2 ให้ "แผนกที่ต้องมีเวรก่อนจองพัก" อ่านจาก settings.departments (kind = 'ops')
-- แทนที่ฝัง ('AM','OD') ในโค้ด — รันใน Supabase SQL Editor หลังอัปเดต AP107+
-- วิธีใช้: เปิดฟังก์ชันเดิมด้วย  select pg_get_functiondef('public.book_break_slot_v2'::regproc);
-- แล้วแทนที่ 2 บรรทัดที่มี  p_dept in ('AM', 'OD')  ด้วย  public.k36_dept_is_ops(p_dept)
-- หรือรันทั้งไฟล์นี้ (สร้างฟังก์ชันช่วย + create or replace ฟังก์ชันจองทั้งก้อน)

create or replace function public.k36_dept_is_ops(p_dept text)
returns boolean language sql stable as $$
  select coalesce((
    select true
      from settings s, jsonb_array_elements(s.value::jsonb) d
     where s.key = 'departments'
       and upper(d->>'id') = upper(p_dept)
       and d->>'kind' = 'ops'
     limit 1
  ), upper(p_dept) in ('AM','OD'));  -- ยังไม่มี departments ใน settings → ใช้ค่าเดิม
$$;

-- จากนั้นในฟังก์ชัน book_break_slot_v2 แทนที่:
--   if v_roster is null and p_dept in ('AM', 'OD') then
-- เป็น
--   if v_roster is null and public.k36_dept_is_ops(p_dept) then
-- และ
--   if not v_found and p_dept in ('AM', 'OD') then
-- เป็น
--   if not v_found and public.k36_dept_is_ops(p_dept) then
