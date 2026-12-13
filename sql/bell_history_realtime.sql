-- หน้ากระดิ่ง (AP328+) ฟัง Realtime จากตาราง bell_history แทน bell_presence
-- รันครั้งเดียวใน Supabase → SQL Editor (รันซ้ำได้ ไม่พัง)
do $$
begin
  if to_regclass('public.bell_history') is not null
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bell_history') then
    alter publication supabase_realtime add table public.bell_history;
    raise notice 'เพิ่ม bell_history เข้า Realtime แล้ว';
  else
    raise notice 'bell_history อยู่ใน Realtime อยู่แล้ว (หรือไม่มีตาราง)';
  end if;
end $$;
-- หมายเหตุ: อย่าเอา bell_presence ออกจาก Realtime — แอป BIZ Checker อาจใช้รับเสียงเรียก
