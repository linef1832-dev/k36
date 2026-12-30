create or replace function k36_private.storage_ok(p_bucket text, p_op text) returns boolean
language plpgsql volatile security definer set search_path to 'public', 'pg_temp' as $$
declare v_hdr json; v_tok text; v_ok boolean := false;
begin
  begin
    v_hdr := nullif(current_setting('request.headers', true), '')::json;
    v_tok := v_hdr ->> 'x-k36-token';
    v_ok := public.k36_auth_uid_ro(v_tok) is not null;
    raise log 'k36_storage_probe bucket=% op=% mode=% ua=%', coalesce(p_bucket, ''), p_op,
      case when v_ok then 'token_ok' when v_tok is not null then 'token_bad' when v_hdr is null then 'no_headers' else 'no_token' end,
      left(coalesce(v_hdr ->> 'user-agent', ''), 40);
  exception when others then null;
  end;
  -- shortcut: monitor mode, lets everyone through like before; change to "return v_ok" once the log shows browsers arrive as token_ok
  return true;
end $$;
revoke all on function k36_private.storage_ok(text, text) from public;
grant execute on function k36_private.storage_ok(text, text) to anon, authenticated;

alter policy "adjust images delete" on storage.objects using (bucket_id = 'adjust-images' and k36_private.storage_ok(bucket_id, 'delete'));
alter policy "adjust images upload" on storage.objects with check (bucket_id = 'adjust-images' and k36_private.storage_ok(bucket_id, 'insert'));
alter policy "bell_app_delete" on storage.objects using (bucket_id = 'bell-app' and k36_private.storage_ok(bucket_id, 'delete'));
alter policy "bell_app_insert" on storage.objects with check (bucket_id = 'bell-app' and k36_private.storage_ok(bucket_id, 'insert'));
alter policy "bell_app_update" on storage.objects using (bucket_id = 'bell-app' and k36_private.storage_ok(bucket_id, 'update')) with check (bucket_id = 'bell-app');
alter policy "k36 delete" on storage.objects using (bucket_id = any (array['staff_images', 'slips']) and k36_private.storage_ok(bucket_id, 'delete'));
alter policy "k36 update" on storage.objects using (bucket_id = any (array['staff_images', 'slips']) and k36_private.storage_ok(bucket_id, 'update'));
alter policy "k36 upload" on storage.objects with check (bucket_id = any (array['staff_images', 'slips']) and k36_private.storage_ok(bucket_id, 'insert'));
alter policy "slips delete" on storage.objects using (bucket_id = 'slips' and k36_private.storage_ok(bucket_id, 'delete'));
alter policy "slips upload" on storage.objects with check (bucket_id = 'slips' and k36_private.storage_ok(bucket_id, 'insert'));
