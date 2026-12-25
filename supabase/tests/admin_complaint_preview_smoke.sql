-- Temporary profiles and claims exist only inside the rolled-back block.
do $$
declare
  citizen uuid := gen_random_uuid();
  administrator uuid := gen_random_uuid();
  expected bigint;
  payload jsonb;
begin
  if has_function_privilege('anon', 'public.civic_admin_complaint_preview(boolean,integer,text,text)', 'EXECUTE') then
    raise exception 'Anonymous role can execute admin preview';
  end if;
  select count(*) into expected from public.complaints;
  begin
    insert into auth.users (id, email_confirmed_at, raw_user_meta_data)
      values (citizen, now(), '{}'), (administrator, now(), '{}');
    update public.profiles set role = 'admin' where id = administrator;
    perform set_config('request.jwt.claim.sub', citizen::text, true);
    set local role authenticated;
    begin
      perform public.civic_admin_complaint_preview(true, 0, '', null);
      raise exception 'Citizen accessed admin preview';
    exception when insufficient_privilege then null;
    end;

    perform set_config('request.jwt.claim.sub', administrator::text, true);
    payload := public.civic_admin_complaint_preview(true, 0, '', null);
    if jsonb_typeof(payload->'rows') is distinct from 'array'
      or jsonb_array_length(payload->'rows') <> least(26, expected)
      or (select coalesce(sum(value::bigint), 0) from jsonb_each_text(payload->'statuses')) <> expected
      or exists (select 1 from jsonb_array_elements(payload->'rows') row
        where row - array['reference','title','category','status','priority','submitted_at','duplicate_reference','duplicate_reason'] <> '{}'::jsonb)
    then
      raise exception 'Admin preview returned an incorrect summary';
    end if;

    reset role;
    update public.profiles set account_status = 'disabled' where id = administrator;
    set local role authenticated;
    begin
      perform public.civic_admin_complaint_preview(false, 0, '', null);
      raise exception 'Disabled admin accessed preview';
    exception when insufficient_privilege then null;
    end;
    raise exception using errcode = 'ZX001', message = 'Rollback admin preview fixtures';
  exception when sqlstate 'ZX001' then
    raise notice 'Admin projection passed; citizen, disabled admin and anonymous access denied.';
  end;
end;
$$;
