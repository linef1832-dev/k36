set local lock_timeout = '5s';
alter table public.settings drop constraint if exists settings_key_key;
drop index if exists public.oa_replies_work_date_idx;
