-- v19 บอท: เผื่อเวลาก่อนย้ายตอนเลิกกะ/ลา/ย้ายเว็บ · เช็คการตอบทุก 20 นาที · ตัดสินยอดทีหลังเมื่ออ่านข้อความไม่ได้ · 31 ธ.ค. 2026
alter table public.ss_holds add column if not exists lost_at timestamptz;   -- เวลาที่เริ่มต้องย้ายแชท (นับเวลาเผื่อ)
insert into public.ss_config(key, value) values ('handover_grace_min', '5'::jsonb), ('handover_offline_now', 'true'::jsonb)
on conflict (key) do nothing;
update public.ss_config set value = '1200'::jsonb, updated_at = now(), updated_by = 'v19' where key = 'credit_check_sec';
-- ss_credit status เพิ่ม: verdict (รอตัดสินยอดคนเดิม) · kept (ไม่หัก) · deducted (หักแล้ว) — คอลัมน์ text เดิมรองรับอยู่แล้ว
