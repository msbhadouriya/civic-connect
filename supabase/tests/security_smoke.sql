-- Run through the authorized CLI. The inner block always rolls back every synthetic record.
do $$
declare
  citizen uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  unverified uuid := gen_random_uuid();
  missing_user uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  hidden_category uuid := gen_random_uuid();
  unverified_area uuid := gen_random_uuid();
  verified_area uuid := gen_random_uuid();
  own_media uuid := gen_random_uuid();
  restricted_media uuid := gen_random_uuid();
  foreign_media uuid := gen_random_uuid();
  own_case uuid := gen_random_uuid();
  public_case uuid := gen_random_uuid();
  private_case uuid := gen_random_uuid();
  unreviewed_case uuid := gen_random_uuid();
  own_notice uuid := gen_random_uuid();
  foreign_notice uuid := gen_random_uuid();
  first_feedback uuid;
  reopened_feedback uuid;
  attempt text;
  tbl text;
begin
  foreach tbl in array array['profiles','complaint_categories','jurisdictions','departments','complaints',
    'complaint_media','complaint_status_history','notifications','feedback','complaint_supports','ai_analysis_logs']
  loop
    if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||tbl))
      or has_table_privilege('anon','public.'||tbl,'select,insert,update,delete,truncate')
      or has_any_column_privilege('anon','public.'||tbl,'select,insert,update') then
      raise exception 'RLS or public grants incorrect for %', tbl;
    end if;
  end loop;
  if has_schema_privilege('anon','civic_private','USAGE')
    or has_function_privilege('authenticated','civic_private.is_active_admin()','EXECUTE')
    or has_table_privilege('authenticated','public.complaints','SELECT')
    or has_any_column_privilege('authenticated','public.ai_analysis_logs','SELECT,INSERT,UPDATE')
    or has_column_privilege('authenticated','public.complaint_media','storage_path','SELECT')
    or has_column_privilege('authenticated','public.profiles','role','UPDATE')
    or has_column_privilege('authenticated','public.profiles','account_status','UPDATE') then
    raise exception 'Unexpected browser role privileges';
  end if;
  begin
    insert into auth.users(id,email_confirmed_at,raw_user_meta_data) values
      (citizen,now(),'{"role":"admin"}'),(outsider,now(),'{}'),(unverified,null,'{}');
    insert into public.complaint_categories(id,name,slug,is_active) values
      (category,'Security fixture','test-'||category,true),
      (hidden_category,'Hidden fixture','test-'||hidden_category,false);
    insert into public.jurisdictions(id,name,jurisdiction_type) values
      (unverified_area,'Unverified fixture','test'),(verified_area,'Verified fixture','test');
    update public.jurisdictions set
      boundary=extensions.st_geomfromtext('MULTIPOLYGON(((0 0,1 0,1 1,0 1,0 0)))',4326),
      boundary_source='Synthetic',boundary_version='test',boundary_license='Synthetic',
      boundary_original_crs='EPSG:4326',boundary_imported_at=now(),boundary_verified_at=now(),
      boundary_verification_status='verified'
    where id=verified_area;
    insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description,is_public,latitude,longitude)
    select fid,'TEST-'||fid,owner,category,'Synthetic private title','Synthetic private description',visible,0,0
    from (values (own_case,citizen,false),(private_case,outsider,false),(public_case,outsider,true),
                 (unreviewed_case,outsider,true)) fixture(fid,owner,visible);
    update public.complaints set verification_status='verified',public_summary='Reviewed fixture',
      public_latitude=23.26,public_longitude=77.41 where id=public_case;
    update public.complaints set verification_status='verified' where id=unreviewed_case;
    update public.complaints set status='in_progress' where id=own_case;
    update public.complaints set status='resolved' where id=own_case;
    insert into public.complaint_media(id,complaint_id,uploaded_by,storage_path,media_type,evidence_type,mime_type,file_size) values
      (own_media,own_case,citizen,'fixture/'||own_media,'image','initial_report','image/png',10),
      (restricted_media,own_case,citizen,'fixture/'||restricted_media,'image','resolution_evidence','image/png',10),
      (foreign_media,public_case,outsider,'fixture/'||foreign_media,'image','initial_report','image/png',10);
    insert into public.notifications(id,user_id,notification_type,title,message) values
      (own_notice,citizen,'test','Test','Test'),(foreign_notice,outsider,'test','Test','Test');
    perform set_config('request.jwt.claim.sub',citizen::text,true);
    set local role authenticated;
    if not exists(select 1 from public.profiles where id=citizen and role='citizen')
      or exists(select 1 from public.profiles where id=outsider)
      or not exists(select 1 from public.complaints where id=own_case and latitude=0)
      or exists(select 1 from public.complaints where id in (private_case,public_case))
      or not exists(select 1 from public.complaint_categories where id=category)
      or exists(select 1 from public.complaint_categories where id=hidden_category)
      or not exists(select 1 from public.jurisdictions where id=verified_area)
      or exists(select 1 from public.jurisdictions where id=unverified_area)
      or not exists(select 1 from public.complaint_media where id=own_media)
      or exists(select 1 from public.complaint_media where id in (foreign_media,restricted_media))
      or exists(select 1 from public.notifications where id=foreign_notice) then
      raise exception 'Citizen ownership or reference scope failed';
    end if;
    if not exists(select 1 from public.civic_public_issues(100) where complaint_id=public_case and summary='Reviewed fixture')
      or exists(select 1 from public.civic_public_issues(100) where complaint_id in (private_case,unreviewed_case,own_case))
      or exists(select 1 from public.civic_public_nearby_issues(0,0,50) where complaint_id=public_case)
      or not exists(select 1 from public.civic_public_nearby_issues(23.26,77.41,50) where complaint_id=public_case) then
      raise exception 'Public eligibility or coarse location isolation failed';
    end if;
    foreach attempt in array array[
      'select citizen_id from public.complaints',
      'select storage_path from public.complaint_media',
      'select * from public.ai_analysis_logs',
      'update public.profiles set role=''admin''',
      'update public.profiles set account_status=''active''',
      'update public.complaints set status=''resolved''',
      'update public.notifications set message=''forged''',
      'delete from public.complaint_supports',
      'delete from public.complaint_status_history',
      'select public.find_duplicate_candidates(0,0,null)',
      'select civic_private.is_active_admin()',
      format('select public.civic_transition_complaint(%L,''submitted'',''in_progress'')',public_case),
      format('select public.civic_set_complaint_support(%L,true)',private_case),
      format('select public.civic_submit_feedback(%L,4)',public_case),
      format('select public.civic_reopen_complaint(%L,''Some synthetic reason'')',private_case)
    ] loop
      begin
        execute attempt;
        raise exception 'Unexpected permission: %',attempt;
      exception when insufficient_privilege then null;
      end;
    end loop;
    begin
      perform public.civic_public_nearby_issues(0,0,10001);
      raise exception 'Radius limit bypass';
    exception when invalid_parameter_value then null;
    end;
    if public.civic_mark_notifications_read(foreign_notice)<>0 or public.civic_mark_notifications_read(own_notice)<>1
      or public.civic_mark_notifications_read()<>3 or public.civic_mark_notifications_read()<>0 then
      raise exception 'Notification scope or retry failed';
    end if;
    perform public.civic_set_complaint_support(public_case,true);
    perform public.civic_set_complaint_support(public_case,true);
    if (select count(id) from public.complaint_supports where complaint_id=public_case)<>1 then
      raise exception 'Duplicate support accepted';
    end if;
    perform public.civic_set_complaint_support(public_case,false);
    perform public.civic_set_complaint_support(public_case,false);
    first_feedback:=public.civic_submit_feedback(own_case,4,'Synthetic feedback',true);
    begin
      perform public.civic_submit_feedback(own_case,6);
      raise exception 'Invalid rating accepted';
    exception when invalid_parameter_value then null;
    end;
    begin
      perform public.civic_reopen_complaint(own_case,'x');
      raise exception 'Invalid reopening reason accepted';
    exception when invalid_parameter_value then null;
    end;
    if not exists(select 1 from public.complaints where id=own_case and status='resolved')
      or not exists(select 1 from public.feedback where id=first_feedback and not reopen_requested) then
      raise exception 'A failed reopening changed state';
    end if;
    begin
      perform public.civic_submit_feedback(own_case,4);
      raise exception 'Duplicate cycle feedback accepted';
    exception when unique_violation then null;
    end;
    reopened_feedback:=public.civic_reopen_complaint(own_case,'Synthetic reopening');
    if reopened_feedback is distinct from first_feedback then
      raise exception 'Reopen changed feedback identity';
    end if;
    if not exists(select 1 from public.feedback where id=first_feedback and rating=4 and reopen_requested and not resolution_confirmed) then
      raise exception 'Reopen did not preserve feedback';
    end if;
    if not exists(select 1 from public.complaint_status_history where complaint_id=own_case and new_status='reopened') then
      raise exception 'Reopen did not append history';
    end if;
    begin
      perform public.civic_reopen_complaint(own_case,'Retry reopening');
      raise exception 'Repeat reopening accepted';
    exception when insufficient_privilege then null;
    end;
    reset role;
    set local role service_role;
    if public.civic_transition_complaint(own_case,'resolved','reopened')
      or not public.civic_transition_complaint(own_case,'reopened','in_progress')
      or not public.civic_transition_complaint(own_case,'in_progress','resolved') then
      raise exception 'Trusted compare-and-set failed';
    end if;
    reset role;
    set local role authenticated;
    if public.civic_submit_feedback(own_case,5)=first_feedback then raise exception 'Resolution cycle reuse'; end if;
    reset role;
    update public.profiles set account_status='suspended' where id=citizen;
    set local role authenticated;
    if not exists(select 1 from public.complaints where id=own_case) then
      raise exception 'Suspended citizen lost complaint history';
    end if;
    begin
      perform public.civic_set_complaint_support(public_case,true);
      raise exception 'Suspended citizen could mutate';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.civic_reopen_complaint(own_case,'Restricted reopening');
      raise exception 'Suspended citizen could reopen';
    exception when insufficient_privilege then null;
    end;
    perform set_config('request.jwt.claim.sub',missing_user::text,true);
    begin
      perform public.civic_mark_notifications_read();
      raise exception 'Unknown account could mutate';
    exception when insufficient_privilege then null;
    end;
    perform set_config('request.jwt.claim.sub','',true);
    begin
      perform public.civic_public_issues();
      raise exception 'Missing identity could read';
    exception when insufficient_privilege then null;
    end;
    perform set_config('request.jwt.claim.sub',unverified::text,true);
    if exists(select 1 from public.profiles where id=unverified) then raise exception 'Unverified profile visible'; end if;
    begin
      perform public.civic_public_issues();
      raise exception 'Unverified public projection accessible';
    exception when insufficient_privilege then null;
    end;
    reset role;
    update public.profiles set role='admin' where id=outsider;
    perform set_config('request.jwt.claim.sub',outsider::text,true);
    set local role service_role;
    if not civic_private.is_active_admin() then raise exception 'Verified admin identity was rejected'; end if;
    reset role;
    set local role authenticated;
    begin
      perform public.civic_transition_complaint(public_case,'submitted','in_progress');
      raise exception 'Browser role gained admin transition access';
    exception when insufficient_privilege then null;
    end;
    reset role;
    set local role anon;
    begin
      perform public.civic_public_issues();
      raise exception 'Anonymous public projection accessible';
    exception when insufficient_privilege then null;
    end;
    reset role;
    raise sqlstate 'CC026' using message='Rollback successful RLS checks';
  exception when sqlstate 'CC026' then null;
  end;
  if exists(select 1 from auth.users where id in (citizen,outsider,unverified))
    or exists(select 1 from public.complaints where id in (own_case,private_case,public_case,unreviewed_case)) then
    raise exception 'Synthetic records survived rollback';
  end if;
end;
$$;
