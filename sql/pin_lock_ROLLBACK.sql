create or replace function public.check_pin(p_user_id bigint, p_pin text)
returns boolean
language sql
security definer
set search_path to 'public'
as $$
    select exists (select 1 from public.user_pins where user_id = p_user_id and pin = p_pin and p_pin is not null);
$$;

create or replace function public.verify_login(p_username text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_user  public.users%rowtype;
    v_pin   text;
begin
    if p_pin is null or length(p_pin) <> 6 then
        return jsonb_build_object('status', 'wrong_pin');
    end if;

    select * into v_user from public.users where username ilike p_username limit 1;
    if not found then
        return jsonb_build_object('status', 'not_found');
    end if;

    select pin into v_pin from public.user_pins where user_id = v_user.id;

    if v_pin is null then
        insert into public.user_pins (user_id, pin) values (v_user.id, p_pin)
        on conflict (user_id) do update set pin = excluded.pin, updated_at = now();
        update public.users set has_pin = true where id = v_user.id;
        v_user.has_pin := true;
        return jsonb_build_object('status', 'first_set', 'user', to_jsonb(v_user));
    end if;

    if v_pin <> p_pin then
        return jsonb_build_object('status', 'wrong_pin');
    end if;

    return jsonb_build_object('status', 'ok', 'user', to_jsonb(v_user));
end;
$$;

create or replace function public.set_user_pin(p_user_id bigint, p_old_pin text, p_new_pin text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_pin text;
begin
    if p_new_pin is null or length(p_new_pin) <> 6 then
        return jsonb_build_object('ok', false, 'reason', 'invalid');
    end if;

    select pin into v_pin from public.user_pins where user_id = p_user_id;

    if v_pin is not null and (p_old_pin is null or v_pin <> p_old_pin) then
        return jsonb_build_object('ok', false, 'reason', 'wrong_old_pin');
    end if;

    insert into public.user_pins (user_id, pin) values (p_user_id, p_new_pin)
    on conflict (user_id) do update set pin = excluded.pin, updated_at = now();
    update public.users set has_pin = true where id = p_user_id;
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.reset_user_pin(p_admin_id bigint, p_admin_pin text, p_target_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_admin_role text;
    v_admin_pin  text;
begin
    select role into v_admin_role from public.users where id = p_admin_id;
    if v_admin_role is null or v_admin_role not in ('admin', 'manager') then
        return jsonb_build_object('ok', false, 'reason', 'not_admin');
    end if;

    select pin into v_admin_pin from public.user_pins where user_id = p_admin_id;
    if v_admin_pin is null or v_admin_pin <> p_admin_pin then
        return jsonb_build_object('ok', false, 'reason', 'wrong_admin_pin');
    end if;

    delete from public.user_pins where user_id = p_target_id;
    update public.users set has_pin = false where id = p_target_id;
    return jsonb_build_object('ok', true);
end;
$$;

drop function if exists k36_private.pin_note(bigint, boolean);
drop function if exists k36_private.pin_locked(bigint);
drop table if exists public.k36_pin_fails;
