-- คำที่หัวหน้าเพิ่มเองให้ตัวตรวจคำผิด LINE OA (หน้า นับแชท LINE OA → แท็บ คำผิด → จัดการคำ)
-- ส่วนเสริม Chrome "นับแชท" ≥3.7.0 ดึงไปใช้ทุก 10 นาที · ไม่เปิด realtime
--   kind = 'ok'   : คำที่ถูก ไม่ต้องเตือน (word)
--   kind = 'typo' : คำผิด → คำที่ถูก (word → fix) · sure=false = เตือนสีส้ม (อาจผิด)
create table if not exists public.spell_words (
  id          bigserial primary key,
  kind        text        not null check (kind in ('ok','typo')),
  word        text        not null,
  fix         text        default '',
  sure        boolean     not null default true,
  created_by  text        default '',
  created_at  timestamptz not null default now(),
  unique (kind, word)
);
alter table public.spell_words enable row level security;
drop policy if exists "spell_words_anon_all" on public.spell_words;
create policy "spell_words_anon_all" on public.spell_words for all to anon using (true) with check (true);
