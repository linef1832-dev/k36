-- ================================================================
--  K36: กฎ "ต้องรอเวรออกก่อนจองพัก" ใช้กับแผนกประเภท "ปฏิบัติการ"
--  อ่านจาก settings.departments (ตั้งที่ ตั้งค่าระบบ → รายการแผนก)
--  รันทั้งไฟล์นี้ใน Supabase SQL Editor ครั้งเดียว
-- ================================================================

create or replace function public.k36_dept_is_ops(p_dept text)
returns boolean language sql stable as $$
  select coalesce((
    select true
      from settings s, jsonb_array_elements(s.value::jsonb) d
     where s.key = 'departments'
       and upper(d->>'id') = upper(p_dept)
       and d->>'kind' = 'ops'
     limit 1
  ), false);
$$;

CREATE OR REPLACE FUNCTION public.book_break_slot_v2(p_work_date text, p_staff text, p_team text, p_shift text, p_slot text, p_dept text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
    v_role      text;
    v_ct        text;
    v_found     boolean := false;
    v_daily     int;
    v_gap       int;
    v_a1        int;
    v_a2        int;
    v_b1        int;
    v_b2        int;
    v_cnt       int;
    v_roster    jsonb;
    v_cfg       jsonb;
    v_team      text;
    v_members   text[];
    v_n         int;
    v_raw       int;
    v_cap       int;
    v_used      int;
    s_start     text;
    s_end       text;
    r           record;
begin
    -- 🔒 ล็อกต่อ (วัน+รอบ): สองคนกดวินาทีเดียวกัน = เข้าคิวทีละคน
    perform pg_advisory_xact_lock(hashtext(p_work_date || '|' || p_slot));

    -- ── กันลงซ้ำรอบเดิม ──
    if exists (select 1 from schedules
               where work_date::text = p_work_date and lower(staff_name) = lower(p_staff)
                 and time_slot = p_slot and shift_name = p_shift) then
        return jsonb_build_object('ok', true, 'dup', true);
    end if;

    -- ── 1) โควตา/วัน ──
    v_daily := coalesce((select nullif(trim(value), '')::int from settings where key = 'daily_limit'), 2);
    select count(*) into v_cnt from schedules
      where work_date::text = p_work_date and lower(staff_name) = lower(p_staff);
    if v_cnt >= v_daily then
        return jsonb_build_object('ok', false, 'reason', 'daily',
            'team', '', 'min_remain', 0, 'total', v_cnt, 'cap', v_daily, 'used', v_cnt);
    end if;

    -- ── 2) เว้นระยะห่างขั้นต่ำจากรอบของตัวเอง (settings.break_gap_min นาที · 0 = ห้ามติดกันเฉยๆ) ──
    s_start := split_part(p_slot, '-', 1);
    s_end   := split_part(p_slot, '-', 2);
    v_gap := coalesce((select nullif(trim(value), '')::int from settings where key = 'break_gap_min'), 0);

    if v_gap <= 0 then
        -- กฎเดิม: ห้ามรอบชนขอบกันพอดี
        if exists (select 1 from schedules
                   where work_date::text = p_work_date and lower(staff_name) = lower(p_staff)
                     and shift_name = p_shift
                     and (split_part(time_slot, '-', 2) = s_start or split_part(time_slot, '-', 1) = s_end)) then
            return jsonb_build_object('ok', false, 'reason', 'adjacent',
                'team', '', 'min_remain', 0, 'total', 0, 'cap', 0, 'used', 0);
        end if;
    else
        -- ระยะห่างจริงเป็นนาที (วนข้ามเที่ยงคืนได้) ต้อง >= v_gap
        v_b1 := (split_part(s_start, ':', 1))::int * 60 + (split_part(s_start, ':', 2))::int;
        v_b2 := (split_part(s_end,   ':', 1))::int * 60 + (split_part(s_end,   ':', 2))::int;
        if exists (
            select 1 from schedules sc
             where sc.work_date::text = p_work_date and lower(sc.staff_name) = lower(p_staff)
               and sc.shift_name = p_shift
               and least(
                     ((v_b1 - ((split_part(split_part(sc.time_slot, '-', 2), ':', 1))::int * 60 + (split_part(split_part(sc.time_slot, '-', 2), ':', 2))::int)) % 1440 + 1440) % 1440,
                     ((((split_part(split_part(sc.time_slot, '-', 1), ':', 1))::int * 60 + (split_part(split_part(sc.time_slot, '-', 1), ':', 2))::int) - v_b2) % 1440 + 1440) % 1440
                   ) < v_gap
        ) then
            return jsonb_build_object('ok', false, 'reason', 'gap',
                'team', '', 'min_remain', v_gap, 'total', 0, 'cap', 0, 'used', 0);
        end if;
    end if;

    -- ── 3) เพดานคนเฝ้า จากตารางเวรจริง ──
    select value::jsonb into v_roster from settings
      where key = 'duty_roster_' || p_dept || '_' || p_work_date || '_' || p_shift;
    select value::jsonb into v_cfg from settings where key = 'break_min_remain';

    -- 🔒 เวรของกะนี้ยังไม่ออก → พนักงานปกติลงไม่ได้ (หัวหน้า/แอดมิน/คนเช็คแบบกะ ไม่ติดล็อก)
    -- ⚠️ เฉพาะแผนก AM/OD — แผนกอื่นไม่มีระบบเวร ไม่ติดล็อก
    if v_roster is null and public.k36_dept_is_ops(p_dept) then
        select role, check_type into v_role, v_ct
          from users where lower(username) = lower(p_staff) limit 1;
        if coalesce(v_role, '') not in ('manager', 'admin') and coalesce(v_ct, '') <> 'shift' then
            return jsonb_build_object('ok', false, 'reason', 'no_roster',
                'team', '', 'min_remain', 0, 'total', 0, 'cap', 0, 'used', 0);
        end if;
    end if;

    if v_roster is not null then
        -- ทุกเว็บที่พนักงานคนนี้รับผิดชอบ (หลัก + รอง)
        for r in (
            select distinct x.t
            from (
                select je.key as t
                  from jsonb_each(v_roster) je, jsonb_array_elements(je.value) m
                 where lower(coalesce(m->>'username','')) = lower(p_staff)
                   and coalesce(m->>'username','') not like '%ขาดคน%'
                union
                select m->>'secondary_team'
                  from jsonb_each(v_roster) je, jsonb_array_elements(je.value) m
                 where lower(coalesce(m->>'username','')) = lower(p_staff)
                   and coalesce(m->>'secondary_team','') <> ''
            ) x
            where x.t is not null and x.t <> ''
        ) loop
            v_team := r.t;
            v_found := true;   -- มีชื่อในเวรอย่างน้อย 1 เว็บ

            -- สมาชิกรวมของเว็บนั้น: หลักของเว็บ + คนที่มีเว็บนี้เป็นรอง (ไม่นับช่องขาดคน)
            select coalesce(array_agg(distinct q.u), '{}') into v_members from (
                select m->>'username' as u
                  from jsonb_array_elements(coalesce(v_roster->v_team, '[]'::jsonb)) m
                 where coalesce(m->>'username','') <> '' and coalesce(m->>'username','') not like '%ขาดคน%'
                union
                select m->>'username'
                  from jsonb_each(v_roster) je, jsonb_array_elements(je.value) m
                 where m->>'secondary_team' = v_team
                   and coalesce(m->>'username','') <> '' and coalesce(m->>'username','') not like '%ขาดคน%'
            ) q;
            v_n := coalesce(array_length(v_members, 1), 0);

            if v_n >= 2 then
                -- ค่า "เฝ้า≥" ที่ตั้งเอง (ถ้ามี) ชนะขั้นบันได
                v_raw := null;
                begin
                    v_raw := nullif(trim(coalesce(v_cfg->p_dept->p_shift->>v_team, '')), '')::int;
                exception when others then v_raw := null;
                end;

                if v_raw is null then
                    v_cap := least(v_n, case
                        when v_n <= 4  then 1  when v_n <= 7  then 2
                        when v_n <= 10 then 3  when v_n <= 14 then 4
                        when v_n <= 20 then 5  when v_n <= 25 then 6
                        when v_n <= 30 then 7  when v_n <= 35 then 8
                        when v_n <= 40 then 9  when v_n <= 45 then 10
                        when v_n <= 50 then 11
                        else 11 + ceil((v_n - 50) / 5.0)::int end);
                else
                    v_cap := greatest(0, v_n - v_raw);
                end if;

                -- คนของเว็บนี้ที่พักรอบเดียวกันอยู่แล้ว (ไม่นับตัวเอง)
                select count(*) into v_used from schedules
                  where work_date::text = p_work_date and time_slot = p_slot
                    and lower(staff_name) <> lower(p_staff)
                    and staff_name = any(v_members);

                if v_used >= v_cap then
                    return jsonb_build_object('ok', false,
                        'team', v_team, 'min_remain', v_n - v_cap,
                        'total', v_n, 'cap', v_cap, 'used', v_used);
                end if;
            end if;
        end loop;

        -- 🔒 เวรออกแล้ว แต่ไม่มีชื่อคนนี้ในเวรเลย (เช่น เพิ่งสลับกะมา) → พนักงานปกติ AM/OD ลงไม่ได้
        if not v_found and public.k36_dept_is_ops(p_dept) then
            select role, check_type into v_role, v_ct
              from users where lower(username) = lower(p_staff) limit 1;
            if coalesce(v_role, '') not in ('manager', 'admin') and coalesce(v_ct, '') <> 'shift' then
                return jsonb_build_object('ok', false, 'reason', 'not_in',
                    'team', '', 'min_remain', 0, 'total', 0, 'cap', 0, 'used', 0);
            end if;
        end if;
    end if;

    -- ✅ ผ่านทุกด่าน → บันทึก
    insert into schedules (work_date, staff_name, team, shift_name, time_slot, department)
    values (p_work_date::date, p_staff, p_team, p_shift, p_slot, p_dept);

    return jsonb_build_object('ok', true);
end;
$function$
