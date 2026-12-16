create schema if not exists k36_private;
grant usage on schema k36_private to anon, authenticated;

create table if not exists k36_private.guard_config (
  key text primary key,
  value text not null
);
insert into k36_private.guard_config(key, value) values
  ('users_rows', 'observe'),
  ('users_cols', 'observe'),
  ('settings_keys', 'observe')
on conflict (key) do nothing;

create table if not exists k36_private.guard_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  rule text,
  tbl text,
  op text,
  target text,
  uid bigint,
  has_hdr boolean,
  allowed boolean,
  mode text,
  ua text,
  referer text
);
revoke all on k36_private.guard_config from anon, authenticated, public;
revoke all on k36_private.guard_log from anon, authenticated, public;

create or replace function k36_private.guard(p_rule text, p_tbl text, p_op text, p_target text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  h json;
  tok text;
  v_uid bigint;
  ok boolean := false;
  v_mode text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;
  tok := h->>'x-k36-token';
  if tok is not null then
    v_uid := public.k36_auth_uid(tok);
  end if;
  if v_uid is not null then
    ok := public.k36_user_has_perm(v_uid, 'admin')
       or public.k36_user_has_perm(v_uid, 'admin_users')
       or public.k36_user_has_perm(v_uid, 'admin_perms')
       or public.k36_user_has_perm(v_uid, 'admin_settings');
  end if;
  select value into v_mode from k36_private.guard_config where key = p_rule;
  v_mode := coalesce(v_mode, 'observe');
  if not ok and v_mode = 'enforce' then
    raise exception 'K36_FORBIDDEN ไม่มีสิทธิ์ทำรายการนี้ หรือยังไม่ได้เข้าสู่ระบบใหม่ กรุณาออกจากระบบแล้วเข้าใหม่ 1 ครั้ง' using errcode = '42501';
  end if;
  if (select count(*) from k36_private.guard_log where at > now() - interval '1 hour') < 500 then
    insert into k36_private.guard_log(rule, tbl, op, target, uid, has_hdr, allowed, mode, ua, referer)
    values (p_rule, p_tbl, p_op, left(p_target, 200), v_uid, tok is not null, ok, v_mode, left(h->>'user-agent', 120), left(h->>'referer', 120));
  end if;
end;
$$;
revoke all on function k36_private.guard(text, text, text, text) from public;
grant execute on function k36_private.guard(text, text, text, text) to anon, authenticated;

create or replace function k36_private.users_guard_trg()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  cols text;
begin
  if current_user not in ('anon', 'authenticated') then
    return coalesce(new, old);
  end if;
  begin
    if tg_op = 'INSERT' then
      perform k36_private.guard('users_rows', 'users', 'INSERT', new.username);
    elsif tg_op = 'DELETE' then
      perform k36_private.guard('users_rows', 'users', 'DELETE', old.id::text || ':' || coalesce(old.username, ''));
    else
      cols := concat_ws(',',
        case when new.id is distinct from old.id then 'id' end,
        case when new.username is distinct from old.username then 'username' end,
        case when new.department is distinct from old.department then 'department' end,
        case when new.role is distinct from old.role then 'role' end,
        case when new.has_pin is distinct from old.has_pin then 'has_pin' end);
      if cols <> '' then
        perform k36_private.guard('users_cols', 'users', 'UPDATE', old.id::text || ':' || cols);
      end if;
    end if;
  exception
    when sqlstate '42501' then raise;
    when others then null;
  end;
  return coalesce(new, old);
end;
$$;

create or replace function k36_private.settings_guard_trg()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.key = old.key and new.value is not distinct from old.value then
    return new;
  end if;
  begin
    perform k36_private.guard('settings_keys', 'settings', tg_op, coalesce(old.key, new.key));
  exception
    when sqlstate '42501' then raise;
    when others then null;
  end;
  return coalesce(new, old);
end;
$$;

drop trigger if exists k36_users_guard on public.users;
create trigger k36_users_guard before insert or update or delete on public.users
for each row execute function k36_private.users_guard_trg();

drop trigger if exists k36_settings_guard_ins on public.settings;
create trigger k36_settings_guard_ins before insert on public.settings
for each row when (new.key in ('dept_menu_rules', 'departments'))
execute function k36_private.settings_guard_trg();

drop trigger if exists k36_settings_guard_upd on public.settings;
create trigger k36_settings_guard_upd before update on public.settings
for each row when (new.key in ('dept_menu_rules', 'departments') or old.key in ('dept_menu_rules', 'departments'))
execute function k36_private.settings_guard_trg();

drop trigger if exists k36_settings_guard_del on public.settings;
create trigger k36_settings_guard_del before delete on public.settings
for each row when (old.key in ('dept_menu_rules', 'departments'))
execute function k36_private.settings_guard_trg();

create or replace function public.k36_ping()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  h json;
  tok text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;
  tok := h->>'x-k36-token';
  return jsonb_build_object('hdr', tok is not null, 'uid', tok is not null and public.k36_auth_uid(tok) is not null);
end;
$$;
revoke all on function public.k36_ping() from public;
grant execute on function public.k36_ping() to anon, authenticated;
