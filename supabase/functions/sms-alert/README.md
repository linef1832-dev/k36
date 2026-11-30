# ระบบแจ้งเหตุทาง SMS (ไฟดับ / เน็ตล่ม)

พนักงานไม่มีเน็ต → ส่ง SMS หรือโทรเข้าเบอร์ Twilio → ระบบบันทึก + เด้ง Telegram หัวหน้า → ดูประวัติ/เปิดปิดได้ที่หลังบ้าน K36 เมนู **ระบบบอท → แจ้งไฟดับ (SMS)**

## ติดตั้งครั้งเดียว

1. **ฐานข้อมูล** — Supabase → SQL Editor → รัน `sql/sms_alert.sql`
2. **Edge Function** (ต้องมี Supabase CLI)
   ```bash
   supabase link --project-ref evuzlihhbicmuvpjwwln
   supabase secrets set TWILIO_AUTH_TOKEN=<Auth Token จากหน้า Twilio Console>
   supabase functions deploy sms-alert --no-verify-jwt
   ```
   URL ที่ได้: `https://evuzlihhbicmuvpjwwln.supabase.co/functions/v1/sms-alert`
3. **Twilio** — Phone Numbers → Manage → Active numbers → เลือกเบอร์ → Configure
   - Messaging → *A message comes in* → Webhook, HTTP POST → URL ข้างบน
   - Voice → *A call comes in* → Webhook, HTTP POST → URL ข้างบน + `?voice=1`
4. **หลังบ้าน K36** → แท็บ *ตั้งค่า* → ใส่ Telegram token / chat id / เบอร์ Twilio → กด *ทดสอบ Telegram* → เปิดสวิตช์ระบบ
5. **เบอร์พนักงาน** → แท็บ *เบอร์พนักงาน* → เพิ่มเบอร์ (รูปแบบ +รหัสประเทศ เช่น `+639171234567`) ผูกกับชื่อพนักงาน

## วิธีใช้ฝั่งพนักงาน

- ส่ง SMS ไปเบอร์ Twilio: พิมพ์ `ไฟดับ` / `เน็ตล่ม` / `กลับมาแล้ว` (หรือเลข `1` `2` `3`)
- หรือ **โทรเข้าเบอร์ Twilio** — ระบบตัดสายทันที ไม่เสียเงิน แต่หัวหน้าได้รับแจ้ง "โทรแจ้ง (สัญญาณฉุกเฉิน)"

## หมายเหตุ

- บัญชี Twilio แบบทดลอง (Trial) รับ SMS/โทรได้เฉพาะจากเบอร์ที่ Verify ไว้ใน Twilio ก่อน — อัปเกรดแล้วจึงรับได้ทุกเบอร์
- ปิดสวิตช์ระบบ = ไม่บันทึก ไม่แจ้ง (ใช้ตอนทดสอบหรือปิดชั่วคราว)
