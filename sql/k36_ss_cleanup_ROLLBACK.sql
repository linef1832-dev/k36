-- ย้อนกลับ k36_ss_cleanup.sql (จะเปิดช่องให้คนนอกเรียกได้อีก ใช้เมื่อจำเป็นเท่านั้น)
grant execute on function public.botlink_take_ss_notices() to anon, authenticated, service_role;
create or replace function public.ss_hook_probe(data text, event text)
returns json language sql security definer set search_path to 'public' as $function$
  select json_build_object('ok', true, 'event', event, 'len', length(data));
$function$;
grant execute on function public.ss_hook_probe(text, text) to anon, authenticated, service_role;
