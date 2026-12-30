-- แยกช่องเก็บบัตรล็อกอิน (k36_auth_tokens): โปรแกรมบนเครื่อง (BIZ) กับเว็บ ไม่ดันกันออก
-- เดิม: เก็บ 20 ใบ/คน รวมทุกโปรแกรม → ล็อกอินเว็บบ่อย ใบของ BIZ ถูกลบก่อน 30 วัน
-- ใหม่: เว็บ 20 ใบเท่าเดิม · โปรแกรม 5 ใบ · ล็อกอินใหม่ลบเฉพาะใบเก่าสุดของประเภทเดียวกัน
-- ไม่แตะ: วิธีตรวจ PIN, อายุ 30 วัน, กฎ RLS, สิทธิ์เรียกฟังก์ชัน · ไม่ลบบัตรที่มีอยู่ตอนรันไฟล์นี้
-- ใบที่ไม่รู้ที่มา (ua ว่าง = ออกก่อน 30 ธ.ค. 2026) นับเป็นเว็บเหมือนเดิม
-- ย้อนกลับ: sql/k36_token_slots_ROLLBACK.sql
begin;

alter table public.k36_auth_tokens add column if not exists ua text
  default left((nullif(current_setting('request.headers', true), '')::json ->> 'user-agent'), 200);

create or replace function public.k36_login(p_username text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_res jsonb;
  v_uid bigint;
  v_tok text;
  v_ua  text := left((nullif(current_setting('request.headers', true), '')::json ->> 'user-agent'), 200);
  v_app boolean := v_ua is not null and v_ua not like 'Mozilla/%';   -- true = โปรแกรมบนเครื่อง (BIZ)
begin
  v_res := public.verify_login(p_username, p_pin);
  if v_res is null or (v_res->>'status') not in ('ok', 'first_set') then
    return v_res;
  end if;
  v_uid := nullif(v_res->'user'->>'id', '')::bigint;
  if v_uid is null then
    return v_res;
  end if;
  v_tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  perform pg_advisory_xact_lock(hashtextextended('k36_login:' || v_uid, 0));   -- คนเดียวกันล็อกอินพร้อมกัน → ต่อคิว กันลบชนกัน
  delete from public.k36_auth_tokens where user_id = v_uid and expires_at <= now();
  -- เว้นที่ให้ใบใหม่ 1 ใบ เฉพาะช่องของประเภทเดียวกัน
  delete from public.k36_auth_tokens
  where user_id = v_uid and token_hash in (
    select token_hash from public.k36_auth_tokens
    where user_id = v_uid
      and (ua is not null and ua not like 'Mozilla/%') = v_app
    order by created_at desc
    offset case when v_app then 4 else 19 end
  );
  insert into public.k36_auth_tokens (token_hash, user_id, ua)
  values (encode(sha256(convert_to(v_tok, 'UTF8')), 'hex'), v_uid, v_ua);
  return v_res || jsonb_build_object('token', v_tok);
end;
$function$;

commit;
