-- ตรวจว่า Supabase Realtime (publication supabase_realtime) ครอบคลุมตารางที่หน้าเว็บ K36 subscribe อยู่หรือยัง
-- รันใน Supabase → SQL Editor
-- 1) ดูว่าตอนนี้มีตารางไหนบ้าง
select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1;

-- 2) เพิ่มตารางที่ยังขาด (idempotent — ตารางที่มีอยู่แล้วจะถูกข้าม)
do $$
declare t text;
begin
  foreach t in array array[
    'settings','users','schedules','scheduled_tasks','leave_requests','fines','staff_records','staff_record_logs',
    'tg_case_logs','image_gallery','external_sheets','discord_voice_logs','break_punches','bo_sites','bell_presence','bell_history',
    'chatcount_settings','telegram_groups','oa_views'
  ] loop
    if to_regclass('public.' || t) is not null
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
      raise notice 'added %', t;
    end if;
  end loop;
end $$;

-- 3) ตารางที่ส่ง DELETE/UPDATE แบบมี payload.old ครบ ต้องตั้ง replica identity (ไม่บังคับ แต่หน้าเว็บบางหน้าอ่าน payload.old)
-- alter table public.schedules replica identity full;
-- alter table public.leave_requests replica identity full;
