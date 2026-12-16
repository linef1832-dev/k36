create table if not exists public.k36_auth_tokens (
  token_hash text primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);
create index if not exists k36_auth_tokens_user_idx on public.k36_auth_tokens (user_id);
alter table public.k36_auth_tokens enable row level security;
revoke all on table public.k36_auth_tokens from public, anon, authenticated;

create or replace function public.k36_auth_uid(p_token text)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hash text;
  v_uid bigint;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select t.user_id into v_uid
  from public.k36_auth_tokens t
  join public.users u on u.id = t.user_id
  where t.token_hash = v_hash and t.expires_at > now();
  if v_uid is null then
    return null;
  end if;
  update public.k36_auth_tokens
  set last_used_at = now()
  where token_hash = v_hash and last_used_at < now() - interval '10 minutes';
  return v_uid;
end;
$$;

create or replace function public.k36_user_has_perm(p_uid bigint, p_perm text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_dept text;
  v_rules jsonb;
  v_depts jsonb;
  v_default text;
  v_alias text;
  v_family text;
  v_set jsonb;
begin
  select upper(trim(coalesce(department, ''))) into v_dept from public.users where id = p_uid;
  if not found then
    return false;
  end if;
  begin
    select value::jsonb into v_rules from public.settings where key = 'dept_menu_rules';
  exception when others then
    v_rules := null;
  end;
  if v_rules is null or jsonb_typeof(v_rules) <> 'object' then
    return false;
  end if;
  begin
    select value::jsonb into v_depts from public.settings where key = 'departments';
  exception when others then
    v_depts := null;
  end;
  if v_depts is null or jsonb_typeof(v_depts) <> 'array' or jsonb_array_length(v_depts) = 0 then
    v_depts := '[{"id":"AM","kind":"ops","family":"AM","order":1},{"id":"OD","kind":"ops","family":"OD","order":2},{"id":"AMQL","kind":"trainer","family":"AM","order":3},{"id":"ODQL","kind":"trainer","family":"OD","order":4}]'::jsonb;
  end if;
  select upper(d->>'id') into v_default
  from jsonb_array_elements(v_depts) with ordinality as x(d, ord)
  where d->>'kind' = 'ops'
  order by coalesce(nullif(d->>'order', '')::numeric, 999), ord
  limit 1;
  if v_default is null then
    select upper(d->>'id') into v_default
    from jsonb_array_elements(v_depts) with ordinality as x(d, ord)
    order by coalesce(nullif(d->>'order', '')::numeric, 999), ord
    limit 1;
  end if;
  v_default := coalesce(v_default, 'AM');
  if v_dept = '' then
    v_dept := v_default;
  end if;
  v_alias := case v_dept when 'TRAINER' then 'AMQL' when 'TRAINER_AM' then 'AMQL' when 'TRAINER_OD' then 'ODQL' else null end;
  if v_alias is not null and exists (select 1 from jsonb_array_elements(v_depts) d where upper(d->>'id') = v_alias) then
    v_dept := v_alias;
  end if;
  if v_dept = 'SPECIAL' then
    v_dept := v_default;
  end if;
  v_set := v_rules -> v_dept;
  if v_set is null or jsonb_typeof(v_set) <> 'array' then
    select coalesce(nullif(upper(d->>'family'), ''), v_dept) into v_family
    from jsonb_array_elements(v_depts) d
    where upper(d->>'id') = v_dept
    limit 1;
    v_family := coalesce(v_family, v_dept);
    v_set := v_rules -> v_family;
    if v_set is null or jsonb_typeof(v_set) <> 'array' then
      v_set := v_rules -> v_default;
    end if;
  end if;
  if v_set is null or jsonb_typeof(v_set) <> 'array' then
    return false;
  end if;
  return v_set ? p_perm;
end;
$$;

create or replace function public.k36_login(p_username text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
$$;

create or replace function public.k36_pw_list(p_token text, p_user_filter bigint default null, p_q text default null, p_limit integer default 24, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid bigint;
  v_all boolean;
  v_q text;
  v_lim integer;
  v_off integer;
  v_count bigint;
  v_rows jsonb;
begin
  v_uid := public.k36_auth_uid(p_token);
  if v_uid is null then
    raise exception 'K36_AUTH' using errcode = '28000';
  end if;
  v_all := public.k36_user_has_perm(v_uid, 'password_view_all');
  v_q := nullif(regexp_replace(coalesce(p_q, ''), '[%,()*\\]', '', 'g'), '');
  v_lim := least(greatest(coalesce(p_limit, 24), 1), 200);
  v_off := greatest(coalesce(p_offset, 0), 0);
  select count(*) into v_count
  from public.user_passwords p
  where (case when v_all then (p_user_filter is null or p.user_id = p_user_filter) else p.user_id = v_uid end)
    and (v_q is null or p.site_name ilike '%' || v_q || '%' or p.login_user ilike '%' || v_q || '%' or p.site_url ilike '%' || v_q || '%');
  select coalesce(jsonb_agg(r.j order by r.created_at desc nulls last, r.id desc), '[]'::jsonb) into v_rows
  from (
    select p.created_at, p.id,
      jsonb_build_object('id', p.id, 'user_id', p.user_id, 'site_name', p.site_name, 'site_url', p.site_url,
        'login_user', p.login_user, 'login_pass', p.login_pass, 'created_at', p.created_at,
        'users', case when u.id is null then null else jsonb_build_object('username', u.username) end) as j
    from public.user_passwords p
    left join public.users u on u.id = p.user_id
    where (case when v_all then (p_user_filter is null or p.user_id = p_user_filter) else p.user_id = v_uid end)
      and (v_q is null or p.site_name ilike '%' || v_q || '%' or p.login_user ilike '%' || v_q || '%' or p.site_url ilike '%' || v_q || '%')
    order by p.created_at desc nulls last, p.id desc
    limit v_lim offset v_off
  ) r;
  return jsonb_build_object('rows', v_rows, 'count', v_count, 'view_all', v_all, 'uid', v_uid);
end;
$$;

create or replace function public.k36_pw_save(p_token text, p_id bigint, p_site_name text, p_site_url text, p_login_user text, p_login_pass text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid bigint;
  v_all boolean;
  v_id bigint;
begin
  v_uid := public.k36_auth_uid(p_token);
  if v_uid is null then
    raise exception 'K36_AUTH' using errcode = '28000';
  end if;
  if coalesce(trim(p_site_name), '') = '' or coalesce(p_login_pass, '') = '' then
    raise exception 'K36_INVALID' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.user_passwords (user_id, site_name, site_url, login_user, login_pass)
    values (v_uid, p_site_name, p_site_url, p_login_user, p_login_pass)
    returning id into v_id;
    return jsonb_build_object('id', v_id);
  end if;
  v_all := public.k36_user_has_perm(v_uid, 'password_view_all');
  update public.user_passwords
  set site_name = p_site_name, site_url = p_site_url, login_user = p_login_user, login_pass = p_login_pass
  where id = p_id and (v_all or user_id = v_uid)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.k36_pw_delete(p_token text, p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid bigint;
  v_all boolean;
  v_id bigint;
begin
  v_uid := public.k36_auth_uid(p_token);
  if v_uid is null then
    raise exception 'K36_AUTH' using errcode = '28000';
  end if;
  v_all := public.k36_user_has_perm(v_uid, 'password_view_all');
  delete from public.user_passwords
  where id = p_id and (v_all or user_id = v_uid)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

revoke all on function public.k36_auth_uid(text) from public, anon, authenticated;
revoke all on function public.k36_user_has_perm(bigint, text) from public, anon, authenticated;
revoke all on function public.k36_login(text, text) from public;
revoke all on function public.k36_pw_list(text, bigint, text, integer, integer) from public;
revoke all on function public.k36_pw_save(text, bigint, text, text, text, text) from public;
revoke all on function public.k36_pw_delete(text, bigint) from public;
grant execute on function public.k36_login(text, text) to anon, authenticated;
grant execute on function public.k36_pw_list(text, bigint, text, integer, integer) to anon, authenticated;
grant execute on function public.k36_pw_save(text, bigint, text, text, text, text) to anon, authenticated;
grant execute on function public.k36_pw_delete(text, bigint) to anon, authenticated;
