-- ย้อนกลับ k36_token_slots.sql: กลับไปเก็บ 20 ใบ/คน รวมทุกโปรแกรม (คอลัมน์ ua คงไว้ งานอื่นใช้อยู่)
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
  delete from public.k36_auth_tokens where user_id = v_uid and expires_at <= now();
  delete from public.k36_auth_tokens
  where user_id = v_uid and token_hash in (
    select token_hash from public.k36_auth_tokens
    where user_id = v_uid
    order by created_at desc
    offset 19
  );
  insert into public.k36_auth_tokens (token_hash, user_id)
  values (encode(sha256(convert_to(v_tok, 'UTF8')), 'hex'), v_uid);
  return v_res || jsonb_build_object('token', v_tok);
end;
$function$;
