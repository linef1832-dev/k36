-- แบบ C: แชทที่รับต่อตอนเปลี่ยนกะ/ลา/ย้ายเว็บ → +1 เมื่อคนรับพิมพ์ตอบครั้งแรก · ทางเลือกกระจายแชทต้นกะ · 31 ธ.ค. 2026
create table if not exists public.ss_credit (
  id bigserial primary key,
  session_id text not null,
  chat_user_id text not null,
  web text not null,
  work_date date not null,
  shift text not null,
  username text not null,
  sys_user_id bigint not null,
  reason text not null,                       -- shift_end / leave / moved_web / spread / (ต่อจากแชทรอตอบ: away_*)
  status text not null default 'pending',     -- pending รอตอบ · credited ได้ +1 แล้ว · dropped ไม่ได้ (ไม่ตอบ) · moved ถูกเกลี่ยไปคนอื่น
  at timestamptz not null default now(),
  checked_at timestamptz,
  done_at timestamptz
);
create index if not exists ss_credit_pending on public.ss_credit (status, checked_at);
create index if not exists ss_credit_sess on public.ss_credit (session_id, username);
alter table public.ss_credit enable row level security;   -- ใช้ผ่าน service role ของบอทเท่านั้น

alter table public.ss_log add column if not exists pending boolean not null default false;   -- รับต่อ: +1 เมื่อตอบ

insert into public.ss_config(key, value) values
  ('handover_credit', 'true'::jsonb), ('handover_spread', '"now"'::jsonb), ('handover_wait_min', '5'::jsonb),
  ('smart_wait_min', '15'::jsonb), ('handover_cap', '2'::jsonb), ('spread_window_min', '30'::jsonb), ('credit_check_sec', '120'::jsonb)
on conflict (key) do nothing;

create or replace function public.ss_purge() returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  delete from ss_log    where at < now() - interval '90 days';
  delete from ss_events where ended_at is not null and ended_at < now() - interval '30 days';
  delete from ss_inbox  where at < now() - interval '2 days';
  delete from ss_counts where work_date < current_date - 60;
  delete from ss_streak where work_date < current_date - 60;
  delete from ss_break_snap where at < now() - interval '1 day';
  delete from ss_locks  where until < now() - interval '1 hour';
  delete from ss_moved  where at < now() - interval '7 days';
  delete from ss_break_notice where created_at < now() - interval '2 days';
  delete from ss_credit where at < now() - interval '7 days' and status <> 'pending';
end $function$;

-- ประวัติในหน้า K36 ส่ง pending ด้วย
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
             l.cust_name, c.name as line_name, l.deducted, l.pending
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
