-- =====================================================================
--  บัตร realtime (ใช้ตารางที่ล็อกด้วย x-k36-token) + ยกเลิกโทเค็นตอนออกจากระบบ / เตะออก
--
--  ทำไม: realtime แนบ header x-k36-token ไม่ได้ → หลังล็อกตาราง (PR #209–#212) ทุกหน้าไม่ได้รับอัปเดตสด
--  วิธี : Edge Function k36-rt-ticket แลกโทเค็น K36 → JWT ของ Supabase Auth แล้วผูก session_id ของ JWT กับโทเค็นใบนั้น
--         โทเค็นถูกลบ / หมดอายุ / ลบพนักงาน → JWT ใบนั้นอ่านอะไรไม่ได้ทันที
--  ไม่แตะกฎเดิม (k36_gate ฯลฯ) · เพิ่มเฉพาะกฎ "อ่าน" ให้ role authenticated ใน 19 ตารางที่ล็อกและเปิด realtime
--
--  ลำดับใช้งาน: 1) ปิด Allow new users to sign up ใน Supabase → Authentication
--               2) รันไฟล์นี้  3) deploy k36-rt-ticket (verify_jwt = false)  4) merge เว็บ
--  ถอยกลับ: k36_realtime_ticket_ROLLBACK.sql
-- =====================================================================
begin;
set local lock_timeout = '3s';   -- รอล็อกตารางนานเกิน → ยกเลิกทั้งไฟล์ ไม่ค้างเว็บ (รันใหม่ได้)

-- ---------- ที่เก็บ (ไม่มีใครอ่านตรงได้ ใช้ผ่านฟังก์ชันด้านล่างเท่านั้น)
create table if not exists k36_private.rt_accounts (
  user_id bigint primary key references public.users(id) on delete cascade,
  pass text not null
);
create table if not exists k36_private.rt_sessions (
  session_id text primary key,
  token_hash text not null references public.k36_auth_tokens(token_hash) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists rt_sessions_token_idx on k36_private.rt_sessions(token_hash);
alter table k36_private.rt_accounts enable row level security;
alter table k36_private.rt_sessions enable row level security;
revoke all on k36_private.rt_accounts, k36_private.rt_sessions from public, anon, authenticated;

-- ---------- ใช้โดย Edge Function เท่านั้น (service_role)
create or replace function public.k36_rt_identity(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid bigint := public.k36_auth_uid(p_token);
  v_pass text;
  v_email text;
begin
  if v_uid is null then
    return null;
  end if;
  insert into k36_private.rt_accounts(user_id, pass)
  values (v_uid, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
  on conflict (user_id) do nothing;
  select pass into v_pass from k36_private.rt_accounts where user_id = v_uid;
  v_email := 'k36-' || v_uid || '@realtime.k36.invalid';
  return jsonb_build_object('email', v_email, 'pass', v_pass,
    'auth_id', (select id from auth.users where email = v_email limit 1));
end;
$$;

create or replace function public.k36_rt_bind(p_token text, p_session text, p_ttl integer)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid bigint := public.k36_auth_uid(p_token);
begin
  if v_uid is null or coalesce(p_session, '') = '' then
    return false;
  end if;
  delete from k36_private.rt_sessions where expires_at < now();
  delete from auth.sessions s using auth.users a
  where a.id = s.user_id
    and a.email = 'k36-' || v_uid || '@realtime.k36.invalid'
    and s.created_at < now() - make_interval(secs => p_ttl) - interval '10 minutes';
  insert into k36_private.rt_sessions(session_id, token_hash, expires_at)
  values (p_session, encode(sha256(convert_to(p_token, 'UTF8')), 'hex'),
          now() + make_interval(secs => p_ttl) + interval '10 minutes')
  on conflict (session_id) do nothing;
  return true;
end;
$$;

revoke all on function public.k36_rt_identity(text) from public, anon, authenticated;
revoke all on function public.k36_rt_bind(text, text, integer) from public, anon, authenticated;
grant execute on function public.k36_rt_identity(text) to service_role;
grant execute on function public.k36_rt_bind(text, text, integer) to service_role;

-- ---------- ตัวตรวจในกฎ RLS: JWT ใบนี้ผูกกับโทเค็น K36 ที่ยังใช้ได้ไหม
create or replace function k36_private.rt_ok()
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1
    from k36_private.rt_sessions s
    join public.k36_auth_tokens t on t.token_hash = s.token_hash
    where s.session_id = nullif(current_setting('request.jwt.claims', true), '')::json ->> 'session_id'
      and t.expires_at > now()
  );
$$;
revoke all on function k36_private.rt_ok() from public, anon;
grant execute on function k36_private.rt_ok() to authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'adjust_groups','adjust_refs','bell_history','bell_presence','chatcount_settings',
    'discord_voice_logs','external_sheets','fines','image_gallery','leave_requests',
    'oa_views','scheduled_tasks','schedules','settings','staff_record_logs',
    'staff_records','telegram_groups','tg_case_logs','users']
  loop
    execute format('drop policy if exists k36_rt_read on public.%I', t);
    execute format('create policy k36_rt_read on public.%I for select to authenticated using ((select k36_private.rt_ok()))', t);
  end loop;
end $$;

-- ---------- ออกจากระบบ: ลบโทเค็นใบนี้ใบเดียว (เครื่องอื่นของคนเดียวกันไม่หลุด)
create or replace function public.k36_logout(p_token text)
returns void
language sql
security definer
set search_path to 'public', 'pg_temp'
as $$
  delete from public.k36_auth_tokens
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

-- ---------- จดว่าโทเค็นออกให้โปรแกรมไหน (ไม่ต้องแก้ k36_login: ค่าเริ่มต้นอ่าน user-agent ของคำขอล็อกอินเอง)
-- โทเค็นเดิมก่อนรันไฟล์นี้ = null (ไม่รู้ที่มา)
alter table public.k36_auth_tokens add column if not exists ua text;
alter table public.k36_auth_tokens alter column ua
  set default left(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', 200);

-- ---------- เตะออก: ลบโทเค็น "ของเบราว์เซอร์" ทุกใบของคนที่เลือก (ต้องมีสิทธิ์ admin_users เหมือนปุ่มในเว็บ)
-- โปรแกรมบนเครื่องพนักงาน (user-agent = node) ใช้โทเค็นชนิดเดียวกัน → ไม่ลบ เพราะปุ่มเตะเดิมมีผลแค่เว็บ
-- โทเค็นเดิมที่ไม่รู้ที่มา → ไม่ลบ · เว็บยังหลุดด้วย force_logout แบบเดิม และหมดไปเองใน 30 วัน
create or replace function public.k36_revoke_tokens(p_token text, p_ids bigint[])
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid bigint := public.k36_auth_uid(p_token);
  n integer;
begin
  if v_uid is null or not public.k36_user_has_perm(v_uid, 'admin_users') then
    raise exception 'K36_AUTH ต้องมีสิทธิ์จัดการผู้ใช้' using errcode = '42501';
  end if;
  delete from public.k36_auth_tokens where user_id = any(p_ids) and ua like 'Mozilla/%' and ua not ilike '%electron%';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.k36_logout(text) from public;
revoke all on function public.k36_revoke_tokens(text, bigint[]) from public;
grant execute on function public.k36_logout(text) to anon, authenticated;
grant execute on function public.k36_revoke_tokens(text, bigint[]) to anon, authenticated;

commit;
