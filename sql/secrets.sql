create table if not exists public.k36_secrets (
  key text primary key,
  value text not null default '',
  updated_by text,
  updated_at timestamptz not null default now()
);

alter table public.k36_secrets enable row level security;
revoke all on public.k36_secrets from anon, authenticated;

create or replace function public.k36_secret_perm(p_key text)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select case p_key
    when 'tg_bot_token' then 'withdrawal_report'
    when 'sop_telegram_config' then 'sop'
    when 'telegram_bot_config' then 'kbiz'
  end;
$$;

create or replace function public.k36_secret_get(p_token text, p_key text)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_perm text := public.k36_secret_perm(p_key);
  v_val text;
begin
  if v_perm is null then
    raise exception 'K36_INPUT ไม่รู้จักค่านี้' using errcode = '22023';
  end if;
  perform public.k36_cheater_actor(p_token, v_perm);
  select value into v_val from public.k36_secrets where key = p_key;
  return v_val;
end;
$$;

create or replace function public.k36_secret_set(p_token text, p_key text, p_value text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_perm text := public.k36_secret_perm(p_key);
  v_name text;
begin
  if v_perm is null then
    raise exception 'K36_INPUT ไม่รู้จักค่านี้' using errcode = '22023';
  end if;
  v_name := public.k36_cheater_actor(p_token, v_perm);
  if p_value is null then
    delete from public.k36_secrets where key = p_key;
  else
    insert into public.k36_secrets (key, value, updated_by) values (p_key, p_value, v_name)
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  end if;
end;
$$;

insert into public.k36_secrets (key, value, updated_by)
select key, value, 'migrate' from public.settings
where key in ('tg_bot_token', 'sop_telegram_config', 'telegram_bot_config') and coalesce(value, '') <> ''
on conflict (key) do nothing;
