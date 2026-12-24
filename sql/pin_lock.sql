create table if not exists public.k36_pin_fails (
  user_id bigint primary key,
  fails int not null default 0,
  last_fail timestamptz not null default now(),
  locked_until timestamptz
);

alter table public.k36_pin_fails enable row level security;
revoke all on public.k36_pin_fails from anon, authenticated;

create or replace function k36_private.pin_locked(p_uid bigint)
returns int
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce((select ceil(extract(epoch from locked_until - now()))::int from public.k36_pin_fails where user_id = p_uid and locked_until > now()), 0);
$$;

create or replace function k36_private.pin_note(p_uid bigint, p_ok boolean)
returns int
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_fails int;
begin
  if p_ok then
    delete from public.k36_pin_fails where user_id = p_uid;
    return 5;
  end if;
  insert into public.k36_pin_fails as f (user_id, fails, last_fail) values (p_uid, 1, now())
  on conflict (user_id) do update
    set fails = case when f.last_fail < now() - interval '15 minutes' then 1 else f.fails + 1 end, last_fail = now()
  returning fails into v_fails;
  if v_fails >= 5 then
    update public.k36_pin_fails set fails = 0, locked_until = now() + interval '5 minutes' where user_id = p_uid;
    return 0;
  end if;
  return 5 - v_fails;
end;
$$;

revoke all on function k36_private.pin_locked(bigint) from public, anon, authenticated;
revoke all on function k36_private.pin_note(bigint, boolean) from public, anon, authenticated;

create or replace function public.check_pin(p_user_id bigint, p_pin text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pin text;
begin
  if p_pin is null then
    return false;
  end if;
  select pin into v_pin from public.user_pins where user_id = p_user_id;
  if v_pin is null or k36_private.pin_locked(p_user_id) > 0 then
    return false;
  end if;
  perform k36_private.pin_note(p_user_id, v_pin = p_pin);
  return v_pin = p_pin;
end;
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
    v_wait  int;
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

    v_wait := k36_private.pin_locked(v_user.id);
    if v_wait > 0 then
        return jsonb_build_object('status', 'wrong_pin', 'locked_sec', v_wait);
    end if;

    if v_pin <> p_pin then
        v_wait := k36_private.pin_note(v_user.id, false);
        return jsonb_build_object('status', 'wrong_pin', 'tries_left', v_wait, 'locked_sec', case when v_wait = 0 then 300 else 0 end);
    end if;

    perform k36_private.pin_note(v_user.id, true);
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
    v_wait int;
begin
    if p_new_pin is null or length(p_new_pin) <> 6 then
        return jsonb_build_object('ok', false, 'reason', 'invalid');
    end if;

    select pin into v_pin from public.user_pins where user_id = p_user_id;

    if v_pin is not null then
        v_wait := k36_private.pin_locked(p_user_id);
        if v_wait > 0 then
            return jsonb_build_object('ok', false, 'reason', 'wrong_old_pin', 'locked_sec', v_wait);
        end if;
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
    v_wait int;
begin
    select role into v_admin_role from public.users where id = p_admin_id;
    if v_admin_role is null or v_admin_role not in ('admin', 'manager') then
        return jsonb_build_object('ok', false, 'reason', 'not_admin');
    end if;

    select pin into v_admin_pin from public.user_pins where user_id = p_admin_id;
    v_wait := k36_private.pin_locked(p_admin_id);
    if v_wait > 0 then
        return jsonb_build_object('ok', false, 'reason', 'wrong_admin_pin', 'locked_sec', v_wait);
    end if;
    if v_admin_pin is null or p_admin_pin is null or v_admin_pin <> p_admin_pin then
        if v_admin_pin is not null then
            v_wait := k36_private.pin_note(p_admin_id, false);
        end if;
        return jsonb_build_object('ok', false, 'reason', 'wrong_admin_pin', 'locked_sec', case when v_wait = 0 and v_admin_pin is not null then 300 else 0 end);
    end if;
    perform k36_private.pin_note(p_admin_id, true);

    delete from public.user_pins where user_id = p_target_id;
    update public.users set has_pin = false where id = p_target_id;
    delete from public.k36_pin_fails where user_id = p_target_id;
    return jsonb_build_object('ok', true);
end;
$$;
