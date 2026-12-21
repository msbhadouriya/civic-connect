-- Synthetic Auth subjects and rows are confined to an exception subtransaction.
-- RPC calls exercise the real sequence. PostgreSQL sequence gaps can survive rollback.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  unverified uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  inactive uuid := gen_random_uuid();
  k text := 'test-' || gen_random_uuid();
  saved record;
  again record;
  other record;
  attempt text;
begin
  if has_function_privilege('anon','public.civic_create_complaint(text,text,text,uuid,double precision,double precision,text,text)','execute')
    or has_function_privilege('service_role','public.civic_create_complaint(text,text,text,uuid,double precision,double precision,text,text)','execute')
    or not has_function_privilege('authenticated','public.civic_create_complaint(text,text,text,uuid,double precision,double precision,text,text)','execute')
    or has_table_privilege('authenticated','public.complaints','insert,update,delete')
    or has_column_privilege('authenticated','public.complaints','creation_key_hash','select')
    or has_column_privilege('authenticated','public.complaints','creation_payload_hash','select')
    or has_column_privilege('authenticated','public.complaints','creation_key_at','select') then
    raise exception 'Unexpected complaint privilege';
  end if;

  begin
    insert into auth.users(id,email_confirmed_at) values (a,now()),(b,now()),(unverified,null);
    insert into public.complaint_categories(id,name,slug,is_active)
      values (category,'Synthetic category','test-'||category,true),(inactive,'Inactive fixture','test-'||inactive,false);
    perform set_config('request.jwt.claim.sub','',true);
    set local role authenticated;
    begin
      perform public.civic_create_complaint(k,'Fixture','SQL only',category);
      raise exception 'Missing identity could create';
    exception when sqlstate 'CC403' then null; end;
    perform set_config('request.jwt.claim.sub',unverified::text,true);
    begin
      perform public.civic_create_complaint(k,'Fixture','SQL only',category);
      raise exception 'Unverified user could create';
    exception when sqlstate 'CC403' then null; end;
    perform set_config('request.jwt.claim.sub',a::text,true);

    foreach attempt in array array[
      format('select public.civic_create_complaint(%L,%L,%L,%L)',k,U&'\00A0','SQL only',category),
      format('select public.civic_create_complaint(%L,%L,%L,%L,91,0)',k,'Fixture','SQL only',category),
      format('select public.civic_create_complaint(%L,%L,%L,%L,0,null)',k,'Fixture','SQL only',category),
      format('select public.civic_create_complaint(%L,%L,%L,%L,%L,0)',k,'Fixture','SQL only',category,'NaN')
    ] loop
      begin
        execute attempt;
        raise exception 'Invalid creation accepted';
      exception when sqlstate 'CC400' then null; end;
    end loop;
    foreach attempt in array array[inactive::text, gen_random_uuid()::text] loop
      begin
        perform public.civic_create_complaint(k,'Fixture','SQL only',attempt::uuid);
        raise exception 'Inactive/missing category accepted';
      exception when sqlstate 'CC422' then null; end;
    end loop;
    begin
      execute format('select public.civic_create_complaint(%L,%L,%L,%L,p_citizen_id=>%L)',k,'Fixture','SQL only',category,b);
      raise exception 'Owner override accepted';
    exception when undefined_function then null; end;
    begin
      insert into public.complaints(citizen_id,category_id,title,description) values(a,category,'Fixture','SQL only');
      raise exception 'Direct insert accepted';
    exception when insufficient_privilege then null; end;

    select * into strict saved from public.civic_create_complaint(k,'  Fixture  ',' SQL only ',category,23.26,77.41);
    select * into strict again from public.civic_create_complaint(k,'Fixture','SQL only',category,23.26,77.41);
    if saved.replayed or not again.replayed or saved.id <> again.id or saved.created_at <> again.created_at
      or saved.status <> 'submitted' or saved.title <> 'Fixture' or saved.complaint_number !~ '^CC-[0-9]+$' then
      raise exception 'Create or replay result invalid';
    end if;
    begin
      perform public.civic_create_complaint(k,'Different','SQL only',category,23.26,77.41);
      raise exception 'Payload conflict accepted';
    exception when sqlstate 'CC409' then null; end;
    if (select count(id) from public.complaint_status_history where complaint_id=saved.id and new_status='submitted') <> 1
      or not exists(select 1 from public.complaints where id=saved.id and title='Fixture') then
      raise exception 'Owner read/history invalid';
    end if;
    perform set_config('request.jwt.claim.sub',b::text,true);
    if exists(select 1 from public.complaints where id=saved.id) then
      raise exception 'Cross-user complaint visible';
    end if;
    select * into strict other from public.civic_create_complaint(k,'Fixture','SQL only',category);
    if other.id = saved.id or other.replayed then raise exception 'Cross-account key collision'; end if;
    reset role;
    if not exists(select 1 from public.complaints where id=saved.id and citizen_id=a and not is_public
      and verification_status='unverified' and routing_status='unassigned' and department_id is null
      and jurisdiction_id is null and extensions.st_srid(location::extensions.geometry)=4326
      and extensions.st_x(location::extensions.geometry)=77.41 and extensions.st_y(location::extensions.geometry)=23.26)
      or not exists(select 1 from public.complaint_status_history where complaint_id=saved.id
        and changed_by=a and previous_status is null) then
      raise exception 'Incorrect controlled defaults, owner, spatial location or history';
    end if;

    -- Inject a history write failure for just this synthetic subject in the rollback-only subtransaction.
    execute format('alter table public.complaint_status_history add check (changed_by <> %L) not valid',b);
    perform set_config('request.jwt.claim.sub',b::text,true);
    set local role authenticated;
    begin
      perform public.civic_create_complaint(k||'-rollback','Rollback marker','SQL only',category);
      raise exception 'History fixture failed to fail';
    exception when check_violation then null; end;
    reset role;
    if exists(select 1 from public.complaints where citizen_id=b and title='Rollback marker') then
      raise exception 'Complaint survived failed history write';
    end if;

    -- Use explicit numbers on filler fixtures so the quota check does not consume more sequence values.
    perform set_config('request.jwt.claim.sub',a::text,true);
    insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description,
      creation_key_hash,creation_payload_hash,creation_key_at)
    select fid,'TEST-'||fid,a,category,'Quota fixture','SQL only',
      sha256(convert_to(fid::text,'UTF8')),sha256(convert_to('fixture','UTF8')),clock_timestamp()
    from (select gen_random_uuid() as fid from generate_series(1,9)) generated;
    set local role authenticated;
    begin
      perform public.civic_create_complaint(k||'-limit','New case','SQL only',category);
      raise exception 'Direct RPC bypassed quota';
    exception when sqlstate 'CC429' then null; end;
    select * into strict again from public.civic_create_complaint(k,'Fixture','SQL only',category,23.26,77.41);
    if not again.replayed then raise exception 'Quota blocked valid replay'; end if;
    reset role;
    update public.profiles set account_status='suspended' where id=a;
    set local role authenticated;
    begin
      perform public.civic_create_complaint(k,'Fixture','SQL only',category,23.26,77.41);
      raise exception 'Restricted account could replay';
    exception when sqlstate 'CC403' then null; end;
    if not exists(select 1 from public.complaints where id=saved.id) then raise exception 'Restricted owner lost read'; end if;
    reset role;
    set local role anon;
    begin
      perform public.civic_create_complaint(k,'Fixture','SQL only',category);
      raise exception 'Anonymous could create';
    exception when insufficient_privilege then null; end;
    reset role;
    raise sqlstate 'CC033' using message='Rollback successful complaint fixtures';
  exception when sqlstate 'CC033' then null;
  end;
  if exists(select 1 from auth.users where id in (a,b,unverified))
    or exists(select 1 from public.complaints where citizen_id in (a,b))
    or exists(select 1 from public.complaint_categories where id in (category,inactive)) then
    raise exception 'Unexpected persistent fixtures';
  end if;
end;
$$;
