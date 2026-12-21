do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); k uuid:=gen_random_uuid();
  own_id uuid:=gen_random_uuid(); visible uuid:=gen_random_uuid(); hidden uuid:=gen_random_uuid(); no_point uuid:=gen_random_uuid();
  area uuid:=gen_random_uuid(); second_area uuid:=gen_random_uuid(); candidates uuid[];
begin
  if has_function_privilege('authenticated','public.identify_jurisdiction(double precision,double precision,text)','execute')
    or has_function_privilege('authenticated','public.find_duplicate_candidates(double precision,double precision,uuid,double precision,uuid,timestamptz,timestamptz,integer)','execute')
    or has_function_privilege('anon','public.civic_geo_distance(double precision,double precision,double precision,double precision)','execute') then
    raise exception 'Unexpected spatial grant';
  end if;
  begin
    insert into auth.users(id,email_confirmed_at) values(a,now()),(b,now());
    insert into public.complaint_categories(id,name,slug) values(k,'Fixture','test-'||k);
    insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description,latitude,longitude)
      values (own_id,'TEMP-'||own_id,a,k,'Fixture','Synthetic',0,0),
      (visible,'TEMP-'||visible,b,k,'Private input','Synthetic',25,25),
      (hidden,'TEMP-'||hidden,b,k,'Fixture','Synthetic',0,0),
      (no_point,'TEMP-'||no_point,a,k,'No coordinates','Synthetic',null,null);
    update public.complaints set is_public=true,verification_status='verified',public_summary='Reviewed fixture',
      public_latitude=0,public_longitude=0 where id=visible;
    perform set_config('request.jwt.claim.sub',a::text,true);
    set local role authenticated;
    if abs(public.civic_geo_distance(0,0,0,1)-111319.49)>0.1
      or public.civic_geo_distance(80,-179.9,80,179.9) not between 3800 and 4000
      or public.civic_geo_distance(-25,-80,-25,-80)<>0 then raise exception 'Distance mismatch'; end if;
    begin
      perform public.civic_geo_distance('NaN',0,0,0);
      raise exception 'Invalid coordinates accepted';
    exception when invalid_parameter_value then null; end;
    select array_agg(public_id) into candidates from public.civic_geo_public_candidates(own_id);
    if candidates is distinct from array[visible] then raise exception 'Candidate privacy mismatch'; end if;
    begin
      perform public.civic_geo_complaint_jurisdiction(hidden);
      raise exception 'Foreign case received jurisdiction';
    exception when sqlstate 'CG404' then null; end;
    if not exists(select 1 from public.civic_geo_complaint_jurisdiction(no_point) where result='UNAVAILABLE') then
      raise exception 'Missing complaint coordinates should be unavailable';
    end if;
    reset role;
    insert into public.jurisdictions(id,name,jurisdiction_type,boundary,boundary_verification_status,
      boundary_source,boundary_version,boundary_license,boundary_original_crs,boundary_imported_at,boundary_verified_at)
      values(area,'Fixture','test',extensions.st_geomfromtext('MULTIPOLYGON(((0 0,1 0,1 1,0 1,0 0)))',4326),
        'verified','fixture','test','synthetic','EPSG:4326',now(),now());
    set local role authenticated;
    if not exists(select 1 from public.civic_geo_complaint_jurisdiction(own_id) where result='MATCHED' and jurisdiction_id=area) then
      raise exception 'Boundary-inclusive match failed';
    end if;
    perform set_config('request.jwt.claim.sub',b::text,true);
    if not exists(select 1 from public.civic_geo_complaint_jurisdiction(visible) where result='NOT_FOUND') then
      raise exception 'Out-of-boundary point did not return NOT_FOUND';
    end if;
    perform set_config('request.jwt.claim.sub',a::text,true);
    reset role;
    insert into public.jurisdictions(id,name,jurisdiction_type,boundary,boundary_verification_status,
      boundary_source,boundary_version,boundary_license,boundary_original_crs,boundary_imported_at,boundary_verified_at)
      select second_area,'Overlap','test',boundary,'verified','fixture','test','synthetic','EPSG:4326',now(),now()
      from public.jurisdictions where id=area;
    set local role authenticated;
    if not exists(select 1 from public.civic_geo_complaint_jurisdiction(own_id) where result='AMBIGUOUS' and jurisdiction_id is null) then
      raise exception 'Ambiguous jurisdiction was resolved automatically';
    end if;
    reset role;
    update public.profiles set account_status='suspended' where id=a;
    set local role authenticated;
    begin
      perform public.civic_geo_public_candidates(own_id);
      raise exception 'Restricted actor got candidate assessment';
    exception when insufficient_privilege then null; end;
    reset role;
    raise sqlstate 'CG035' using message='Rollback fixtures';
  exception when sqlstate 'CG035' then null;
  end;
  if exists(select 1 from auth.users where id in(a,b)) or exists(select 1 from public.jurisdictions where id in(area,second_area))
    or exists(select 1 from public.complaints where id in(own_id,visible,hidden,no_point)) then raise exception 'Persistent spatial fixtures'; end if;
end;
$$;
