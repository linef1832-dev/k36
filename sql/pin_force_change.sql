-- บังคับพนักงานที่ PIN คาดเดาง่าย ให้ตั้ง PIN ใหม่ตอนล็อกอินครั้งถัดไป
-- ไม่ลบ/รีเซ็ต PIN ใคร PIN เดิมยังใช้ล็อกอินได้ แค่ถูกบังคับให้เปลี่ยนก่อนเข้าใช้งาน
create or replace function k36_private.pin_weak(p text) returns boolean
language plpgsql immutable set search_path to 'pg_temp' as $$
declare i int; a int; b int; asc_ok boolean := true; desc_ok boolean := true;
begin
  if p is null or p !~ '^\d{6}$' then return false; end if;
  if p ~ '^(\d)\1{5}$' then return true; end if;              -- 000000
  if p ~ '^(\d\d)\1\1$' then return true; end if;             -- 121212
  if p ~ '^(\d\d\d)\1$' then return true; end if;             -- 123123
  if p ~ '^(\d)\1(\d)\2(\d)\3$' then return true; end if;     -- 112233
  for i in 1..5 loop
    a := ascii(substr(p, i, 1)); b := ascii(substr(p, i+1, 1));
    if b <> a + 1 then asc_ok := false; end if;
    if b <> a - 1 then desc_ok := false; end if;
  end loop;
  if asc_ok or desc_ok then return true; end if;              -- 123456 / 654321
  if p in ('159753','147258','258369','753951','789456','456123','147852','102030') then return true; end if;
  return false;
end $$;

-- verify_login: PIN ถูกแต่ง่ายเกินไป -> ตอบ must_change (ยังไม่ออกบัตร จนกว่าจะตั้งใหม่)
--               บัญชีที่ยังไม่มี PIN แล้วพิมพ์เลขง่าย -> ตอบ weak_new
create or replace function public.verify_login(p_username text, p_pin text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_user public.users%rowtype; v_pin text; v_wait int;
begin
  if p_pin is null or length(p_pin) <> 6 then return jsonb_build_object('status', 'wrong_pin'); end if;
  select * into v_user from public.users where username ilike p_username limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select pin into v_pin from public.user_pins where user_id = v_user.id;
  if v_pin is null then
    if k36_private.pin_weak(p_pin) then
      return jsonb_build_object('status', 'weak_new', 'user', to_jsonb(v_user));
    end if;
    insert into public.user_pins (user_id, pin) values (v_user.id, p_pin)
      on conflict (user_id) do update set pin = excluded.pin, updated_at = now();
    update public.users set has_pin = true where id = v_user.id;
    v_user.has_pin := true;
    return jsonb_build_object('status', 'first_set', 'user', to_jsonb(v_user));
  end if;
  v_wait := k36_private.pin_locked(v_user.id);
  if v_wait > 0 then return jsonb_build_object('status', 'wrong_pin', 'locked_sec', v_wait); end if;
  if v_pin <> p_pin then
    v_wait := k36_private.pin_note(v_user.id, false);
    return jsonb_build_object('status', 'wrong_pin', 'tries_left', v_wait, 'locked_sec', case when v_wait = 0 then 300 else 0 end);
  end if;
  perform k36_private.pin_note(v_user.id, true);
  if k36_private.pin_weak(v_pin) then
    return jsonb_build_object('status', 'must_change', 'user', to_jsonb(v_user));
  end if;
  return jsonb_build_object('status', 'ok', 'user', to_jsonb(v_user));
end; $function$;

-- set_user_pin: กัน PIN ใหม่ที่ง่ายเกินไป (reason 'weak')
create or replace function public.set_user_pin(p_user_id bigint, p_old_pin text, p_new_pin text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_pin text; v_wait int;
begin
  if p_new_pin is null or length(p_new_pin) <> 6 then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if k36_private.pin_weak(p_new_pin) then return jsonb_build_object('ok', false, 'reason', 'weak'); end if;
  select pin into v_pin from public.user_pins where user_id = p_user_id;
  if v_pin is not null then
    v_wait := k36_private.pin_locked(p_user_id);
    if v_wait > 0 then return jsonb_build_object('ok', false, 'reason', 'wrong_old_pin', 'locked_sec', v_wait); end if;
    if p_old_pin is null or v_pin <> p_old_pin then
      v_wait := k36_private.pin_note(p_user_id, false);
      return jsonb_build_object('ok', false, 'reason', 'wrong_old_pin', 'locked_sec', case when v_wait = 0 then 300 else 0 end);
    end if;
    perform k36_private.pin_note(p_user_id, true);
  end if;
  insert into public.user_pins (user_id, pin) values (p_user_id, p_new_pin)
    on conflict (user_id) do update set pin = excluded.pin, updated_at = now();
  update public.users set has_pin = true where id = p_user_id;
  return jsonb_build_object('ok', true);
end; $function$;
