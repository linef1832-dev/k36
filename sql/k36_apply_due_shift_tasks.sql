-- ================================================================
--  K36: สลับกะอัตโนมัติฝั่งฐานข้อมูล (ไม่ต้องรอแอดมินเปิดหน้าเว็บ)
--  งาน scheduled_tasks ประเภท individual_shift_update ที่ status='pending'
--  และถึงเวลาแล้ว (scheduled_for <= now) → อัปเดต users.allowed_shift แล้ว
--  ตั้ง status='completed' · รันทุก 5 นาทีด้วย pg_cron
--
--  วิธีติดตั้ง (Supabase):
--   1) Dashboard → Database → Extensions → เปิด "pg_cron"
--   2) SQL Editor → วางไฟล์นี้ทั้งไฟล์ → Run
--  หน้าเว็บยังรันตอนแอดมินเปิดหน้าเหมือนเดิม (ทำซ้ำไม่มีผล เพราะเช็ค status)
-- ================================================================

create or replace function public.k36_apply_due_shift_tasks()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r         record;
  v_payload jsonb;
  v_target  text;
  v_uid     text;
  v_uname   text;
  v_done    int := 0;
  v_skip    int := 0;
begin
  for r in
    select id, payload
      from scheduled_tasks
     where task_type = 'individual_shift_update'
       and status = 'pending'
       and scheduled_for <= now()
     order by scheduled_for, id
     for update skip locked
  loop
    begin
      v_payload := case when jsonb_typeof(to_jsonb(r.payload)) = 'string'
                        then (to_jsonb(r.payload) #>> '{}')::jsonb
                        else to_jsonb(r.payload) end;
    exception when others then
      v_payload := '{}'::jsonb;
    end;
    v_target := v_payload ->> 'target_shift';
    v_uid    := v_payload ->> 'user_id';
    v_uname  := v_payload ->> 'user_name';

    if v_target is null or v_target = '' or v_target = 'คงเดิม' then
      -- ไม่มีอะไรต้องเปลี่ยน แค่ปิดงาน
      update scheduled_tasks set status = 'completed' where id = r.id;
      v_skip := v_skip + 1;
      continue;
    end if;

    if v_uid is not null and v_uid <> '' then
      update users set allowed_shift = v_target where id::text = v_uid;
    elsif v_uname is not null and v_uname <> '' then
      update users set allowed_shift = v_target where username = v_uname;
    end if;

    update scheduled_tasks set status = 'completed' where id = r.id;
    v_done := v_done + 1;
  end loop;

  return jsonb_build_object('ok', true, 'applied', v_done, 'closed', v_skip, 'at', now());
end;
$$;

-- ให้ฝั่งเว็บเรียกได้ด้วย (ปุ่ม/ตอนเปิดหน้า) — ปลอดภัยเพราะทำเฉพาะงานที่ถึงเวลาและยัง pending
grant execute on function public.k36_apply_due_shift_tasks() to anon, authenticated;

-- ตั้งเวลาทุก 5 นาที (ต้องเปิด extension pg_cron ก่อน) — รันซ้ำได้ ไม่สร้างซ้ำ
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'k36_apply_due_shift_tasks';
    perform cron.schedule('k36_apply_due_shift_tasks', '*/5 * * * *', $cron$ select public.k36_apply_due_shift_tasks(); $cron$);
  else
    raise notice 'ยังไม่ได้เปิด pg_cron — เปิดที่ Database → Extensions แล้วรันไฟล์นี้อีกครั้ง (ฟังก์ชันสร้างแล้ว เรียกเองได้)';
  end if;
end $$;
