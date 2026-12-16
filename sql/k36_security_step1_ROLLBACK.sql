drop function if exists public.k36_pw_delete(text, bigint);
drop function if exists public.k36_pw_save(text, bigint, text, text, text, text);
drop function if exists public.k36_pw_list(text, bigint, text, integer, integer);
drop function if exists public.k36_login(text, text);
drop function if exists public.k36_user_has_perm(bigint, text);
drop function if exists public.k36_auth_uid(text);
drop table if exists public.k36_auth_tokens;
