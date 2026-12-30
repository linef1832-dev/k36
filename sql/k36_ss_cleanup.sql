-- ข้อ 8: เก็บของทดสอบที่ลืมไว้ + ปิดสิทธิ์ที่เปิดเกินจำเป็น (รันจริงแล้ว 30 ธ.ค. 2026, migration k36_ss_cleanup)
-- botlink_take_ss_notices: ผู้เรียกมีแค่ BOTLINK ซึ่งใช้ sb_secret (service_role)
drop function if exists public.ss_hook_probe(text, text);
revoke execute on function public.botlink_take_ss_notices() from public, anon, authenticated;
grant execute on function public.botlink_take_ss_notices() to service_role;
