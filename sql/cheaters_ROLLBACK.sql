drop function if exists public.k36_cheater_delete(text, bigint);
drop function if exists public.k36_cheater_save(text, bigint, timestamptz, text, text, text[], text[], text, text[]);
drop function if exists public.k36_cheater_list(text);
drop function if exists public.k36_cheater_clean(text[], int, boolean);
drop function if exists public.k36_cheater_actor(text, text);
drop table if exists public.cheaters;
