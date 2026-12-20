-- ย้อนกลับ sql/chatcount_send_mode.sql (ต้องถอยโค้ดบอท/K36 ที่ใช้ send_mode ก่อน)
alter table public.chatcount_rounds drop column if exists send_mode;
alter table public.chatcount_schedules drop column if exists send_mode;
