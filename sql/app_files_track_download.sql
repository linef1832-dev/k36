-- ================================================================
--  K36: ตัวนับดาวน์โหลดคลังไฟล์แบบ atomic (ไม่หล่นเมื่อหลายคนกดพร้อมกัน)
--  บวกตัวนับ + เพิ่มประวัติ ในทรานแซกชันเดียว ล็อกแถวก่อนเขียน
--  รันทั้งไฟล์นี้ใน Supabase SQL Editor ครั้งเดียว
--  (ถ้ายังไม่รัน หน้าเว็บจะใช้วิธีเดิมให้อัตโนมัติ)
-- ================================================================

create or replace function public.app_files_track_download(p_file_id text, p_title text, p_user text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_dl    jsonb;
  v_logs  jsonb;
  v_n     int;
  v_keep  int := 1000;  -- เก็บประวัติล่าสุดกี่รายการ
begin
  -- ล็อกสองแถวนี้จนจบทรานแซกชัน → คนที่กดพร้อมกันต่อคิว ไม่ทับกัน
  insert into settings(key, value) values ('app_files_downloads', '{}') on conflict (key) do nothing;
  insert into settings(key, value) values ('app_files_logs', '[]') on conflict (key) do nothing;

  select coalesce(nullif(value, '')::jsonb, '{}'::jsonb) into v_dl   from settings where key = 'app_files_downloads' for update;
  select coalesce(nullif(value, '')::jsonb, '[]'::jsonb) into v_logs from settings where key = 'app_files_logs'      for update;

  v_n := coalesce((v_dl ->> p_file_id)::int, 0) + 1;
  v_dl := jsonb_set(v_dl, array[p_file_id], to_jsonb(v_n), true);

  v_logs := jsonb_build_array(jsonb_build_object(
              'file_id', p_file_id, 'file_title', p_title, 'user', p_user,
              'ts', (extract(epoch from now()) * 1000)::bigint
            )) || v_logs;
  -- ตัดให้เหลือ v_keep รายการล่าสุด
  if jsonb_array_length(v_logs) > v_keep then
    select jsonb_agg(e) into v_logs from (select e from jsonb_array_elements(v_logs) with ordinality t(e, i) where i <= v_keep order by i) s;
  end if;

  update settings set value = v_dl::text   where key = 'app_files_downloads';
  update settings set value = v_logs::text where key = 'app_files_logs';

  return jsonb_build_object('ok', true, 'count', v_n);
end;
$$;

grant execute on function public.app_files_track_download(text, text, text) to anon, authenticated;
