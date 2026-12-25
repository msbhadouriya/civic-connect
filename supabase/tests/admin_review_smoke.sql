do $$
declare
  citizen uuid:=gen_random_uuid();
  admin_id uuid:=gen_random_uuid();
  ref text:=upper(gen_random_uuid()::text);
  target uuid:=gen_random_uuid();
  state jsonb;
  op text;
begin
  begin
    insert into auth.users(id,email_confirmed_at,raw_user_meta_data) values(citizen,now(),'{}'),(admin_id,now(),'{}');
    update public.profiles set role='admin' where id=admin_id;
    insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description)
      select target,ref,citizen,id,'Temporary test','Temporary complaint review test' from public.complaint_categories limit 1;
    perform set_config('request.jwt.claim.sub',citizen::text,true);
    set local role authenticated;
    begin
      perform public.civic_admin_review(ref);
      raise exception 'Citizen access';
    exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    state:=public.civic_admin_review(ref);
    begin
      perform public.civic_admin_review(ref,'verify',null);
      raise exception 'Missing version accepted';
    exception when serialization_failure then null; end;
    begin
      perform public.civic_admin_review(ref,'resolve',(state->>'version')::timestamptz);
      raise exception 'Skipped verification';
    exception when invalid_parameter_value then null; end;
    foreach op in array array['verify','assign','start','resolve'] loop
      if op='resolve' then
        begin
          perform public.civic_admin_review(ref,op,(state->>'version')::timestamptz,' ');
          raise exception 'Missing remarks accepted';
        exception when invalid_parameter_value then null; end;
      end if;
      state:=public.civic_admin_review(ref,op,(state->>'version')::timestamptz,
        case when op='assign' then 'Internal test' when op='resolve' then 'Test work completed' end);
    end loop;
    perform set_config('request.jwt.claim.sub',citizen::text,true);
    if state->>'status' is distinct from 'resolved' or public.civic_review_state(target)->>'department' is distinct from 'Internal test'
      or (select count(*) from public.notifications where complaint_id=target)<5
      or not exists(select 1 from public.notifications where complaint_id=target and message like '%Test work completed%')
      or (select count(*) from public.complaint_status_history where complaint_id=target)<>4 then
      raise exception 'Review state or history missing';
    end if;
    reset role;
    insert into public.complaints(complaint_number,citizen_id,category_id,title,description)
      select ref||suffix,citizen,category_id,title,description from public.complaints
        cross join (values ('duplicate'),('reject')) t(suffix) where id=target;
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    set local role authenticated;
    foreach op in array array['duplicate','reject'] loop
      state:=public.civic_admin_review(ref||op);
      state:=public.civic_admin_review(ref||op,op,(state->>'version')::timestamptz,ref);
      if state->>'status' is distinct from 'rejected' or (op='duplicate' and state->>'original' is distinct from ref) then
        raise exception 'Incorrect closure';
      end if;
    end loop;
    reset role;
    raise exception using errcode='ZX001',message='Rollback fixtures';
  exception when sqlstate 'ZX001' then null; end;
end $$;
