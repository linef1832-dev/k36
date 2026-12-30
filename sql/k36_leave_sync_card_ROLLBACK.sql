-- ย้อนกลับ k36_leave_sync_card.sql · ตัดสิทธิ์อย่างเดียวก็ได้: update k36_bot_tokens set revoked_at=now() where name='leave_sheet_sync';
begin;
set local lock_timeout = '3s';   -- ตารางกำลังถูกใช้หนัก → ยกเลิกทั้งไฟล์ ไม่ค้างคิวคนอื่น
drop policy if exists k36_leave_sync_read on public.leave_requests;
drop policy if exists k36_leave_sync_ins on public.leave_requests;
drop policy if exists k36_leave_sync_upd on public.leave_requests;
drop policy if exists k36_leave_sync_del on public.leave_requests;
drop policy if exists k36_leave_sync_ins on public.leave_logs;
drop policy if exists k36_leave_sync_read on public.users;
drop policy if exists k36_leave_sync_read on public.settings;
drop policy if exists k36_leave_sync_ins on public.settings;
drop policy if exists k36_leave_sync_upd on public.settings;
commit;
