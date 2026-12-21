do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d_case uuid:=gen_random_uuid();
  k uuid:=gen_random_uuid(); j uuid:=gen_random_uuid(); d1 uuid:=gen_random_uuid(); d2 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid();
begin
  if has_function_privilege('authenticated','civic_private.assign_department(uuid)','execute')
    or has_function_privilege('service_role','civic_private.assign_department(uuid)','execute')
    or has_function_privilege('anon','public.civic_department_directory(uuid,uuid,integer,integer)','execute')
    or has_any_column_privilege('authenticated','civic_private.routing_events','SELECT,INSERT,UPDATE') then
    raise exception 'Unexpected routing grant';
  end if;
  if exists(select 1 from civic_private.routing_activation where enabled) then raise exception 'Hosted routing enabled'; end if;
  begin
    insert into auth.users(id,email_confirmed_at) values(a,now()),(b,now());
    insert into public.complaint_categories(id,name,slug) values(k,'Fixture','test-'||k);
    insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description,latitude,longitude)
      values(c,'TEST-'||c,a,k,'Fixture','Synthetic',0,0),(d_case,'TEST-'||d_case,b,k,'Second','Synthetic',0,0);
    if not exists(select 1 from civic_private.assign_department(c) where state='ROUTING_DISABLED') then raise exception 'Activation gate failed'; end if;
    perform set_config('request.jwt.claim.sub',a::text,true);
    set local role authenticated;
    if not exists(select 1 from public.civic_complaint_routing(c) where state='PENDING_JURISDICTION') then raise exception 'Missing boundary fallback failed'; end if;
    begin
      perform public.civic_complaint_routing_history(d_case);
      raise exception 'Non-owner read history';
    exception when sqlstate 'CG404' then null; end;
    reset role;
    insert into public.jurisdictions(id,name,jurisdiction_type,boundary,boundary_verification_status,
      boundary_source,boundary_version,boundary_license,boundary_original_crs,boundary_imported_at,boundary_verified_at)
      values(j,'Fixture','test',extensions.st_geomfromtext('MULTIPOLYGON(((0 0,1 0,1 1,0 1,0 0)))',4326),
        'verified','synthetic','test','synthetic','EPSG:4326',now(),now());
    insert into public.departments(id,name,department_code,jurisdiction_id,routing_approved_at,routing_approval_source)
      values(d1,'Fixture D1','D1',j,now(),'Synthetic'),(d2,'Fixture D2','D2',j,null,null);
    if not exists(select 1 from public.civic_complaint_routing(c) where state='PENDING_MAPPING') then raise exception 'Missing mapping fallback failed'; end if;
    insert into civic_private.routing_mappings(id,category_id,jurisdiction_id,department_id,is_active,approved_at,approval_source)
      values(m2,k,j,d2,true,now(),'Synthetic');
    if not exists(select 1 from public.civic_complaint_routing(c) where state='DEPARTMENT_INELIGIBLE') then raise exception 'Unverified department was eligible'; end if;
    insert into civic_private.routing_mappings(category_id,jurisdiction_id,department_id,is_active,approved_at,approval_source)
      values(k,j,d1,true,now(),'Synthetic');
    update public.departments set routing_approved_at=now(),routing_approval_source='Synthetic' where id=d2;
    if not exists(select 1 from public.civic_complaint_routing(c) where state='AMBIGUOUS_MAPPING') then raise exception 'Ambiguous mapping was accepted'; end if;
    update civic_private.routing_mappings set is_active=false where id=m2;
    set local role authenticated;
    if (select count(*) from public.civic_department_directory(j,k))<>1
      or not exists(select 1 from public.civic_department_directory(j,k) where id=d1)
      or not exists(select 1 from public.civic_complaint_routing(c) where state='ROUTING_DISABLED')
      or exists(select 1 from public.civic_complaint_routing_history(c)) then raise exception 'Directory or read-only assessment failed'; end if;
    reset role;
    update civic_private.routing_activation set enabled=true;
    if not exists(select 1 from public.civic_complaint_routing(c) where state='ELIGIBLE') then raise exception 'Unique approved mapping was unavailable'; end if;
    if not exists(select 1 from civic_private.assign_department(c) where state='ASSIGNED') then raise exception 'Assignment failed'; end if;
    if not exists(select 1 from civic_private.assign_department(c) where state='ALREADY_ASSIGNED') then raise exception 'Assignment not idempotent'; end if;
    if (select count(*) from civic_private.routing_events where complaint_id=c)<>1
      or not exists(select 1 from public.complaints where id=c and department_id=d1 and jurisdiction_id=j and status='submitted' and routing_status='assigned')
      or (select count(*) from public.complaint_status_history where complaint_id=c)<>1 then
      raise exception 'Assignment, audit or lifecycle invariant failed';
    end if;
    execute format('alter table civic_private.routing_events add check (complaint_id <> %L) not valid',d_case);
    begin
      perform civic_private.assign_department(d_case);
      raise exception 'Fault injection failed';
    exception when check_violation then null; end;
    if exists(select 1 from public.complaints where id=d_case and department_id is not null)
      or exists(select 1 from civic_private.routing_events where complaint_id=d_case) then raise exception 'Audit failure did not roll back assignment'; end if;
    update public.profiles set account_status='suspended' where id=a;
    set local role authenticated;
    if not exists(select 1 from public.civic_complaint_routing_history(c) where state='ASSIGNED') then raise exception 'Restricted owner lost history'; end if;
    reset role;
    begin
      update civic_private.routing_events set reason='changed' where complaint_id=c;
      raise exception 'Audit update succeeded';
    exception when sqlstate '55000' then null; end;
    raise sqlstate 'CR036' using message='Rollback routing checks';
  exception when sqlstate 'CR036' then null;
  end;
  if exists(select 1 from auth.users where id in (a,b))
    or exists(select 1 from public.complaints where id in(c,d_case))
    or exists(select 1 from civic_private.routing_events where complaint_id in(c,d_case))
    or exists(select 1 from civic_private.routing_activation where enabled) then raise exception 'Persistent routing changes'; end if;
end;
$$;
