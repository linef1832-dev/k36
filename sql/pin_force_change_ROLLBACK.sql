-- ย้อนกลับ: เลิกบังคับเปลี่ยน PIN คืน verify_login / set_user_pin เป็นแบบเดิม (ไม่เช็กเลขง่าย)
create or replace function public.verify_login(p_username text, p_pin text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_user public.users%rowtype; v_pin text; v_wait int;
begin
  if p_pin is null or length(p_pin) <> 6 then return jsonb_build_object('status', 'wrong_pin'); end if;
  select * into v_user from public.users where username ilike p_username limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select pin into v_pin from public.user_pins where user_id = v_user.id;
  if v_pin is null then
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
  return jsonb_build_object('status', 'ok', 'user', to_jsonb(v_user));
end; $function$;

create or replace function public.set_user_pin(p_user_id bigint, p_old_pin text, p_new_pin text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_pin text; v_wait int;
begin
  if p_new_pin is null or length(p_new_pin) <> 6 then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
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

drop function if exists k36_private.pin_weak(text);
