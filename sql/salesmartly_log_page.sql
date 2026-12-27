create or replace function public.k36_ss_log(p_token text, p_q text default '', p_reasons text[] default '{}', p_limit int default 20, p_offset int default 0)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid bigint;
  v_q text := lower(btrim(coalesce(p_q, '')));
  v_like text;
  v_lim int := least(greatest(coalesce(p_limit, 20), 1), 200);
  v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  v_uid := public.k36_auth_uid(p_token);
  if v_uid is null then
    raise exception 'K36_LOGIN กรุณาออกจากระบบแล้วเข้าใหม่ 1 ครั้ง' using errcode = '42501';
  end if;
  if not (public.k36_user_has_perm(v_uid, 'salesmartly') or public.k36_user_has_perm(v_uid, 'admin_settings')) then
    raise exception 'K36_FORBIDDEN แผนกของคุณไม่มีสิทธิ์ทำรายการนี้' using errcode = '42501';
  end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return (
    with f as (
      select l.id, l.at, l.web, l.from_name, l.to_name, l.tier, l.reason, l.ok, l.dry_run, l.error, l.session_id
      from public.ss_log l
      where v_q = ''
         or lower(concat_ws(' ', l.web, l.from_name, l.to_name, l.reason, l.tier, l.session_id, l.error)) like v_like
         or l.reason = any(coalesce(p_reasons, '{}'))
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'rows', coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc, x.id desc) from (select * from f order by at desc, id desc limit v_lim offset v_off) x), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.k36_ss_log(text, text, text[], int, int) from public;
grant execute on function public.k36_ss_log(text, text, text[], int, int) to anon, authenticated;
