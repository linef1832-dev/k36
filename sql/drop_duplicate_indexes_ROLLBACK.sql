alter table public.settings add constraint settings_key_key unique (key);
create index if not exists oa_replies_work_date_idx on public.oa_replies using btree (work_date, first_at);
