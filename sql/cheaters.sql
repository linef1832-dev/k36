create table if not exists public.cheaters (
  id bigint generated always as identity primary key,
  username text not null,
  site text not null default '',
  ips text[] not null default '{}',
  fps text[] not null default '{}',
  reason text not null default '',
  images text[] not null default '{}',
  created_by text,
  created_at timestamptz not null default now(),
  updated_by text,
  updated_at timestamptz not null default now()
);

create unique index if not exists cheaters_user_site_key on public.cheaters (lower(username), lower(site));

alter table public.cheaters enable row level security;
revoke all on public.cheaters from anon, authenticated;

create or replace function public.k36_cheater_actor(p_token text, p_perm text)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid bigint;
  v_name text;
begin
  v_uid := public.k36_auth_uid(p_token);
  if v_uid is null then
    raise exception 'K36_LOGIN กรุณาออกจากระบบแล้วเข้าใหม่ 1 ครั้ง' using errcode = '42501';
  end if;
  if not public.k36_user_has_perm(v_uid, p_perm) then
    raise exception 'K36_FORBIDDEN แผนกของคุณไม่มีสิทธิ์ทำรายการนี้' using errcode = '42501';
  end if;
  select username into v_name from public.users where id = v_uid;
  return v_name;
end;
$$;

create or replace function public.k36_cheater_clean(p_list text[], p_max_len int, p_lower boolean)
returns text[]
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(array_agg(v order by ord), '{}')
  from (
    select v, min(ord) as ord
    from (
      select case when p_lower then lower(btrim(x)) else btrim(x) end as v, ord
      from unnest(coalesce(p_list, '{}')) with ordinality as t(x, ord)
    ) a
    where v <> '' and length(v) <= p_max_len
    group by v
  ) b;
$$;

create or replace function public.k36_cheater_list(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  perform public.k36_cheater_actor(p_token, 'cheater');
  return (
    select coalesce(jsonb_agg(to_jsonb(c) order by c.updated_at desc, c.id desc), '[]'::jsonb)
    from (select * from public.cheaters order by updated_at desc, id desc limit 5000) c
  );
end;
$$;

create or replace function public.k36_cheater_save(
  p_token text, p_id bigint, p_prev timestamptz, p_username text, p_site text,
  p_ips text[], p_fps text[], p_reason text, p_images text[]
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_actor text;
  v_user text := btrim(coalesce(p_username, ''));
  v_site text := btrim(coalesce(p_site, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_ips text[] := public.k36_cheater_clean(p_ips, 60, true);
  v_fps text[] := public.k36_cheater_clean(p_fps, 300, false);
  v_imgs text[] := public.k36_cheater_clean(p_images, 500, false);
  v_row public.cheaters;
begin
  v_actor := public.k36_cheater_actor(p_token, 'cheater_edit');
  if v_user = '' or length(v_user) > 100 then
    raise exception 'K36_INPUT ใส่ยูสของคนโกง (ไม่เกิน 100 ตัวอักษร)';
  end if;
  if length(v_site) > 60 or length(v_reason) > 2000 then
    raise exception 'K36_INPUT ชื่อเว็บหรือเหตุผลยาวเกินไป';
  end if;
  if cardinality(v_ips) + cardinality(v_fps) = 0 then
    raise exception 'K36_INPUT ใส่ IP หรือ FP อย่างน้อย 1 ตัว';
  end if;
  if cardinality(v_ips) > 100 or cardinality(v_fps) > 100 or cardinality(v_imgs) > 12 then
    raise exception 'K36_INPUT IP / FP ได้ไม่เกิน 100 ตัว รูปได้ไม่เกิน 12 รูป';
  end if;
  if exists (select 1 from unnest(v_imgs) u where u not like 'https://evuzlihhbicmuvpjwwln.supabase.co/storage/v1/object/public/staff_images/cheater/%') then
    raise exception 'K36_INPUT ลิงก์รูปไม่ถูกต้อง';
  end if;
  begin
    if p_id is null then
      insert into public.cheaters (username, site, ips, fps, reason, images, created_by, updated_by)
      values (v_user, v_site, v_ips, v_fps, v_reason, v_imgs, v_actor, v_actor)
      returning * into v_row;
    else
      update public.cheaters
      set username = v_user, site = v_site, ips = v_ips, fps = v_fps, reason = v_reason, images = v_imgs,
          updated_by = v_actor, updated_at = now()
      where id = p_id and updated_at = p_prev
      returning * into v_row;
      if not found then
        raise exception 'K36_STALE รายการนี้เพิ่งถูกคนอื่นแก้หรือลบ กดรีเฟรชแล้วลองใหม่';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'K36_DUP มียูสนี้ในเว็บนี้อยู่แล้ว';
  end;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.k36_cheater_delete(p_token text, p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_row public.cheaters;
begin
  perform public.k36_cheater_actor(p_token, 'cheater_edit');
  delete from public.cheaters where id = p_id returning * into v_row;
  if not found then
    raise exception 'K36_STALE รายการนี้ถูกลบไปแล้ว';
  end if;
  return to_jsonb(v_row);
end;
$$;

revoke all on function public.k36_cheater_actor(text, text) from public, anon, authenticated;
revoke all on function public.k36_cheater_clean(text[], int, boolean) from public, anon, authenticated;
revoke all on function public.k36_cheater_list(text) from public;
revoke all on function public.k36_cheater_save(text, bigint, timestamptz, text, text, text[], text[], text, text[]) from public;
revoke all on function public.k36_cheater_delete(text, bigint) from public;
grant execute on function public.k36_cheater_list(text) to anon, authenticated;
grant execute on function public.k36_cheater_save(text, bigint, timestamptz, text, text, text[], text[], text, text[]) to anon, authenticated;
grant execute on function public.k36_cheater_delete(text, bigint) to anon, authenticated;
