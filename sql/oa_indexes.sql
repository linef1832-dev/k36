-- ดัชนีให้หน้า "ตรวจนับแชท LINE OA" โหลดเร็ว (รันครั้งเดียวใน Supabase → SQL Editor · ปลอดภัย รันซ้ำได้)
-- แท็บดำเนินการ: ค้นตามวันทำงาน + เรียงเวลากด
create index if not exists oa_actions_date_time_idx on public.oa_actions (work_date, acted_at desc);
create index if not exists oa_actions_chat_idx      on public.oa_actions (chat_id, acted_at);
-- แท็บรายการแชท: ค้นตามวันทำงาน + เรียง first_at · refresh เบาใช้ last_at
create index if not exists oa_replies_date_first_idx on public.oa_replies (work_date, first_at);
create index if not exists oa_replies_last_idx       on public.oa_replies (last_at);
-- ตารางกะ (ใช้หากะของพนักงานในช่วงวัน)
create index if not exists schedules_date_idx on public.schedules (work_date);
