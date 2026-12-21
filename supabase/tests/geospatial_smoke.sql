-- Synthetic data only. The nested block rolls back every fixture and avoids consuming the complaint number sequence.
do $$
declare
  citizen uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  other_category uuid := gen_random_uuid();
  near_a uuid := gen_random_uuid();
  near_b uuid := gen_random_uuid();
  near_c uuid := gen_random_uuid();
  private_report uuid := gen_random_uuid();
  far_report uuid := gen_random_uuid();
  resolved_report uuid := gen_random_uuid();
  no_location uuid := gen_random_uuid();
  older_report uuid := gen_random_uuid();
  municipality uuid := gen_random_uuid();
  ward uuid := gen_random_uuid();
  other_ward uuid := gen_random_uuid();
  origin extensions.geography := public.civic_geo_point(0,0);
  distance double precision;
  results uuid[];
  plan json;
  fn record;
begin
  if not exists(select 1 from pg_extension where extname='postgis' and extnamespace='extensions'::regnamespace)
    or to_regtype('extensions.geography') is null or to_regtype('extensions.geometry') is null then
    raise exception 'PostGIS is unavailable in extensions';
  end if;
  for fn in select p.oid, p.proname, p.prosecdef from pg_proc p
      where p.pronamespace='public'::regnamespace and p.proname in (
        'civic_geo_point','calculate_distance_meters','find_nearby_complaints','find_duplicate_candidates','identify_jurisdiction')
  loop
    if fn.prosecdef or has_function_privilege('anon',fn.oid,'execute')
      or has_function_privilege('authenticated',fn.oid,'execute')
      or not has_function_privilege('service_role',fn.oid,'execute') then
      raise exception 'Unexpected function security: %',fn.proname;
    end if;
  end loop;
  if has_table_privilege('authenticated','public.complaints','select')
    or has_column_privilege('authenticated','public.complaints','location','select')
    or has_column_privilege('authenticated','public.complaints','public_location','select')
    or has_table_privilege('anon','public.profiles','select')
    or has_column_privilege('authenticated','public.profiles','preferred_location','update')
    or has_column_privilege('authenticated','public.profiles','avatar_path','update')
    or (select count(*) from pg_policies where schemaname='storage' and tablename='objects') <> 3 then
    raise exception 'Existing privacy controls changed';
  end if;

  if public.calculate_distance_meters(0,0,0,0) <> 0
    or abs(public.calculate_distance_meters(0,0,0,1)-111319.49)>0.1
    or public.calculate_distance_meters(null,null,0,0) is not null then
    raise exception 'Incorrect distance result';
  end if;
  begin
    perform public.calculate_distance_meters(0,null,1,1);
    raise exception 'Accepted a half-null pair';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.find_nearby_complaints(0,0,'NaN'::float8);
    raise exception 'Accepted a nonfinite radius';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.find_nearby_complaints(0,0,10001);
    raise exception 'Accepted unbounded nearby radius';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.find_nearby_complaints(0,0,p_limit=>101);
    raise exception 'Accepted unbounded result limit';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.find_duplicate_candidates(0,0,category,501);
    raise exception 'Accepted unbounded duplicate radius';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.find_duplicate_candidates(0,0,category,p_reported_from=>now()-interval '367 days');
    raise exception 'Accepted unbounded duplicate time range';
  exception when invalid_parameter_value then null;
  end;

  begin
    insert into auth.users (id) values(citizen);
    update public.profiles set preferred_latitude=23.26,preferred_longitude=77.41 where id=citizen;
    if not exists(select 1 from public.profiles where id=citizen and
      extensions.st_x(preferred_location::extensions.geometry)=77.41 and extensions.st_y(preferred_location::extensions.geometry)=23.26
      and extensions.st_srid(preferred_location::extensions.geometry)=4326) then
      raise exception 'Preferred location coordinates are not synchronized';
    end if;
    insert into public.complaint_categories(id,name,slug) values
      (category,'Synthetic category','test-'||category),(other_category,'Synthetic category 2','test-'||other_category);
    insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description,latitude,longitude,is_public,reported_at)
    select fixture.id,'TEST-'||fixture.id,citizen,fixture.category_id,'Rollback fixture','Synthetic test only',
      fixture.lat,fixture.lng,fixture.visible,statement_timestamp()-fixture.age
    from (values
      (near_a,category,0::float8,0::float8,true,interval '0 days'),
      (near_b,other_category,0::float8,0.0002::float8,true,interval '0 days'),
      (near_c,category,0::float8,0.0005::float8,true,interval '0 days'),
      (private_report,category,0::float8,0.0003::float8,false,interval '0 days'),
      (far_report,category,0::float8,0.02::float8,true,interval '0 days'),
      (resolved_report,category,0::float8,0.0001::float8,true,interval '0 days'),
      (no_location,category,null::float8,null::float8,true,interval '0 days'),
      (older_report,category,0::float8,0.0004::float8,false,interval '60 days')
    ) fixture(id,category_id,lat,lng,visible,age);
    if not exists(select 1 from public.complaints where id=no_location and location is null)
      or not exists(select 1 from public.complaints where id=near_a and extensions.st_equals(location::extensions.geometry,origin::extensions.geometry)) then
      raise exception 'Null or zero coordinate handling failed';
    end if;
    update public.complaints set latitude=23.26,longitude=77.41 where id=far_report;
    if not exists(select 1 from public.complaints where id=far_report and extensions.st_x(location::extensions.geometry)=77.41
      and extensions.st_y(location::extensions.geometry)=23.26) then
      raise exception 'Complaint location did not stay synchronized';
    end if;
    begin
      update public.complaints set latitude=91 where id=near_a;
      raise exception 'Accepted out-of-range latitude';
    exception when check_violation then null; end;
    begin
      update public.complaints set longitude=181 where id=near_a;
      raise exception 'Accepted out-of-range longitude';
    exception when check_violation then null; end;
    begin
      update public.complaints set longitude='NaN'::float8 where id=near_a;
      raise exception 'Accepted NaN longitude';
    exception when check_violation then null; end;
    begin
      update public.profiles set preferred_latitude='Infinity'::float8 where id=citizen;
      raise exception 'Accepted infinite preferred latitude';
    exception when check_violation then null; end;
    begin
      update public.complaints set latitude=null where id=near_a;
      raise exception 'Accepted incomplete complaint coordinate pair';
    exception when check_violation then null; end;
    update public.complaints set status='in_progress' where id in (near_c,resolved_report);
    update public.complaints set status='resolved' where id=resolved_report;

    select array(select complaint_id from public.find_nearby_complaints(0,0,100)) into results;
    if results <> array[near_a,near_b,near_c] then raise exception 'Nearby filters or order failed'; end if;
    if (select count(*) from public.find_nearby_complaints(0,0,100,category,'in_progress')) <> 1
      or (select complaint_id from public.find_nearby_complaints(0,0,100,p_limit=>1,p_offset=>1)) is distinct from near_b then
      raise exception 'Nearby category, status or pagination failed';
    end if;
    distance := public.calculate_distance_meters(0,0,0,0.0005);
    if not exists(select 1 from public.find_nearby_complaints(0,0,distance+0.001) where complaint_id=near_c)
      or exists(select 1 from public.find_nearby_complaints(0,0,distance-0.001) where complaint_id=near_c) then
      raise exception 'Nearby radius boundary failed';
    end if;
    if array(select complaint_id from public.find_duplicate_candidates(0,0,category)) <> array[near_a,private_report,near_c]
      or (select complaint_id from public.find_duplicate_candidates(0,0,category,p_exclude_complaint_id=>near_a,p_limit=>1)) is distinct from private_report
      or not exists(select 1 from public.find_duplicate_candidates(0,0,category,p_reported_from=>now()-interval '61 days') where complaint_id=older_report)
      or exists(select 1 from public.complaints where citizen_id=citizen and duplicate_of is not null) then
      raise exception 'Duplicate candidates changed records or returned unexpected results';
    end if;

    insert into public.jurisdictions(id,name,jurisdiction_type,boundary,boundary_source,boundary_license,boundary_version,
      boundary_original_crs,boundary_imported_at,boundary_verification_status,boundary_verified_at)
    values (
      municipality,'Rollback city','city',extensions.st_multi(extensions.st_makeenvelope(-1,-1,1,1,4326)),
      'Synthetic','Test only','test','EPSG:4326',now(),'verified',now()
    ),(
      ward,'Rollback ward','ward',extensions.st_geomfromtext(
        'MULTIPOLYGON(((0 0,0.1 0,0.1 0.1,0 0.1,0 0)),((0.2 0.2,0.3 0.2,0.3 0.3,0.2 0.3,0.2 0.2)))',4326),
      'Synthetic','Test only','test','EPSG:4326',now(),'verified',now()
    );
    update public.jurisdictions set parent_jurisdiction_id=municipality where id=ward;
    insert into public.jurisdictions(id,name,jurisdiction_type,boundary)
    values(other_ward,'Unverified ward','ward',extensions.st_multi(extensions.st_makeenvelope(-1,-1,1,1,4326)));
    insert into public.jurisdictions(name,jurisdiction_type) values('Missing boundary','ward');
    if array(select jurisdiction_id from public.identify_jurisdiction(0,0)) <> array[ward,municipality]
      or (select hierarchy_depth from public.identify_jurisdiction(0.25,0.25,'ward')) is distinct from 1
      or exists(select 1 from public.identify_jurisdiction(0.15,0.15,'ward'))
      or exists(select 1 from public.identify_jurisdiction(2,2)) then
      raise exception 'Boundary-inclusive, hierarchy, multipolygon or verification filter failed';
    end if;
    begin
      update public.jurisdictions set boundary=extensions.st_geomfromtext('MULTIPOLYGON EMPTY',4326) where id=other_ward;
      raise exception 'Accepted an empty boundary';
    exception when check_violation then null; end;
    begin
      update public.jurisdictions set boundary=extensions.st_geomfromtext('MULTIPOLYGON(((0 0,1 1,0 1,1 0,0 0)))',4326) where id=other_ward;
      raise exception 'Accepted an invalid boundary';
    exception when check_violation then null; end;
    begin
      update public.jurisdictions set boundary=extensions.st_multi(extensions.st_makeenvelope(0,0,1,1,3857)) where id=other_ward;
      raise exception 'Accepted the wrong SRID';
    exception when invalid_parameter_value then null; end;

    set local enable_seqscan=off;
    execute 'explain (format json) select id from public.complaints where location is not null and extensions.st_dwithin(location,$1,100,true)'
      into plan using origin;
    if plan::text not like '%complaints_location_gist_idx%' then raise exception 'Complaint spatial predicate did not use GiST'; end if;
    execute 'explain (format json) select id from public.jurisdictions where is_active and boundary_verification_status=''verified'' and boundary is not null and extensions.st_covers(boundary,$1)'
      into plan using (origin::extensions.geometry);
    if plan::text not like '%jurisdictions_boundary_gist_idx%' then raise exception 'Boundary spatial predicate did not use GiST'; end if;
    reset enable_seqscan;

    set local role service_role;
    if (select count(*) from public.find_nearby_complaints(0,0,100)) <> 3 then
      raise exception 'Trusted invoker cannot run the spatial query';
    end if;
    reset role;
    begin
      set local role anon;
      perform public.calculate_distance_meters(0,0,1,1);
      raise exception 'Anonymous execution succeeded';
    exception when insufficient_privilege then null; end;
    begin
      set local role authenticated;
      perform public.find_nearby_complaints(0,0);
      raise exception 'Citizen execution succeeded';
    exception when insufficient_privilege then null; end;
    raise sqlstate 'CC025' using message='Rollback successful geospatial tests';
  exception when sqlstate 'CC025' then null;
  end;
  if exists(select 1 from auth.users where id=citizen)
    or exists(select 1 from public.complaints where id=near_a)
    or exists(select 1 from public.jurisdictions where id=ward) then
    raise exception 'Unexpected persistent geospatial fixtures';
  end if;
end;
$$;
