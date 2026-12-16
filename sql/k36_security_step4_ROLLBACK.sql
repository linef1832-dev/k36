drop trigger if exists k36_users_guard on public.users;
drop trigger if exists k36_settings_guard_ins on public.settings;
drop trigger if exists k36_settings_guard_upd on public.settings;
drop trigger if exists k36_settings_guard_del on public.settings;
drop function if exists public.k36_ping();
drop schema if exists k36_private cascade;
