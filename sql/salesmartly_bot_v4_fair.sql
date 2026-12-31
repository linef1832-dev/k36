-- กฎนับยอดแบบยุติธรรม (fair_rule) · 31 ธ.ค. 2026
alter table public.ss_log   add column if not exists deducted boolean not null default false;   -- หักยอดคนเดิม 1 (แสดง −1 ในประวัติ)
alter table public.ss_moved add column if not exists deducted boolean not null default true;    -- ตอนย้ายหักยอดคนเดิมไหม (แถวเก่า = away_unanswered = หัก)
insert into public.ss_config(key, value) values ('fair_rule', 'false'::jsonb) on conflict (key) do nothing;
-- ประวัติในหน้า K36 ส่ง deducted ด้วย
CREATE OR REPLACE FUNCTION public.k36_ss_log(p_token text, p_q text DEFAULT ''::text, p_reasons text[] DEFAULT '{}'::text[], p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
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
      select l.id, l.at, l.web, l.from_name, l.to_name, l.tier, l.reason, l.ok, l.dry_run, l.error, l.session_id,
             l.cust_name, c.name as line_name, l.deducted
      from public.ss_log l
      left join public.ss_channels c on c.channel_id = l.channel_id
      where v_q = ''
         or lower(concat_ws(' ', l.web, l.from_name, l.to_name, l.reason, l.tier, l.session_id, l.error, l.cust_name, c.name)) like v_like
         or l.reason = any(coalesce(p_reasons, '{}'))
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'rows', coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc, x.id desc) from (select * from f order by at desc, id desc limit v_lim offset v_off) x), '[]'::jsonb)
    )
  );
end;
$function$;
