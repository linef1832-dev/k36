-- บัตรเฉพาะงานของตัวซิงก์วันหยุด (Google Apps Script) — ใช้ตาราง k36_bot_tokens เดิม
-- สคริปต์ส่ง header x-k36-bot · บัตรต้องมี 'scope:leave_sync' ใน allowed_read
-- ทำได้: อ่านวันหยุด/รายชื่อ · เพิ่ม-แก้-ลบวันหยุดเฉพาะรหัส X TX KL KP X4 PN (XX ที่ลงมือเองแตะไม่ได้) · เพิ่ม leave_logs · settings เฉพาะ leave_sheet_*
-- ไม่แตะกฎเดิมของพนักงาน · ไฟล์นี้ยังไม่สร้างบัตร (ลงทะเบียนด้วย hash ทีหลัง)
-- ย้อนกลับ: sql/k36_leave_sync_card_ROLLBACK.sql
begin;
set local lock_timeout = '3s';   -- ตารางกำลังถูกใช้หนัก → ยกเลิกทั้งไฟล์ ไม่ค้างคิวคนอื่น

drop policy if exists k36_leave_sync_read on public.leave_requests;
create policy k36_leave_sync_read on public.leave_requests for select to anon
  using ((select public.k36_bot_can('scope:leave_sync', false)));

drop policy if exists k36_leave_sync_ins on public.leave_requests;
create policy k36_leave_sync_ins on public.leave_requests for insert to anon
  with check ((select public.k36_bot_can('scope:leave_sync', false))
    and upper(btrim(reason)) in ('X','TX','KL','KP','X4','PN'));

drop policy if exists k36_leave_sync_upd on public.leave_requests;
create policy k36_leave_sync_upd on public.leave_requests for update to anon
  using ((select public.k36_bot_can('scope:leave_sync', false))
    and upper(btrim(reason)) in ('X','TX','KL','KP','X4','PN'))
  with check (upper(btrim(reason)) in ('X','TX','KL','KP','X4','PN'));

drop policy if exists k36_leave_sync_del on public.leave_requests;
create policy k36_leave_sync_del on public.leave_requests for delete to anon
  using ((select public.k36_bot_can('scope:leave_sync', false))
    and upper(btrim(reason)) in ('X','TX','KL','KP','X4','PN'));

drop policy if exists k36_leave_sync_ins on public.leave_logs;
create policy k36_leave_sync_ins on public.leave_logs for insert to anon
  with check ((select public.k36_bot_can('scope:leave_sync', false)) and actor_name = 'ชีตวันหยุด');

drop policy if exists k36_leave_sync_read on public.users;
create policy k36_leave_sync_read on public.users for select to anon
  using ((select public.k36_bot_can('scope:leave_sync', false)));

drop policy if exists k36_leave_sync_read on public.settings;
create policy k36_leave_sync_read on public.settings for select to anon
  using ((select public.k36_bot_can('scope:leave_sync', false))
    and key ~ '^leave_sheet_(beat|((dirty|status)_)?[0-9]{4}-[0-9]{2})$');

drop policy if exists k36_leave_sync_ins on public.settings;
create policy k36_leave_sync_ins on public.settings for insert to anon
  with check ((select public.k36_bot_can('scope:leave_sync', false))
    and key ~ '^leave_sheet_(beat|status_[0-9]{4}-[0-9]{2})$');

drop policy if exists k36_leave_sync_upd on public.settings;
create policy k36_leave_sync_upd on public.settings for update to anon
  using ((select public.k36_bot_can('scope:leave_sync', false))
    and key ~ '^leave_sheet_(beat|status_[0-9]{4}-[0-9]{2})$')
  with check (key ~ '^leave_sheet_(beat|status_[0-9]{4}-[0-9]{2})$');

commit;
