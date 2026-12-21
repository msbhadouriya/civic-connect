begin;
do $$
declare
  citizen uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  own_case uuid := gen_random_uuid();
  hidden_case uuid := gen_random_uuid();
  resolution uuid := gen_random_uuid();
  stale_resolution uuid := gen_random_uuid();
  reopen_key uuid := gen_random_uuid();
  first_feedback uuid;
  support_total bigint;
begin
  if has_function_privilege('authenticated','civic_private.transition_once(uuid,uuid,public.complaint_status,public.complaint_status)','EXECUTE')
    or has_function_privilege('service_role','civic_private.transition_once(uuid,uuid,public.complaint_status,public.complaint_status)','EXECUTE')
    or has_column_privilege('authenticated','public.notifications','event_key','SELECT') then
    raise exception 'Trusted operations or notification internals exposed';
  end if;

  insert into auth.users(id,email_confirmed_at,raw_user_meta_data)
    values (citizen,now(),'{}'),(outsider,now(),'{}');
  insert into public.complaint_categories(id,name,slug) values(category,'Citizen services test','test-'||category);
  insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description,latitude,longitude)
    values(own_case,'TEST-'||own_case,citizen,category,'Synthetic report','Synthetic report',0,0),
      (hidden_case,'TEST-'||hidden_case,outsider,category,'Private report','Private report',0,0);
  if civic_private.transition_once(own_case,stale_resolution,'in_progress','resolved')
    or not civic_private.transition_once(own_case,gen_random_uuid(),'submitted','in_progress')
    or civic_private.transition_once(own_case,stale_resolution,'in_progress','resolved')
    or not civic_private.transition_once(own_case,resolution,'in_progress','resolved')
    or not civic_private.transition_once(own_case,resolution,'in_progress','resolved') then
    raise exception 'Trusted transition or replay failed';
  end if;
  begin
    perform civic_private.transition_once(hidden_case,resolution,'submitted','in_progress');
    raise exception 'Conflicting operation key accepted';
  exception when sqlstate 'CF409' then null;
  end;
  if (select count(*) from public.complaint_status_history where complaint_id=own_case)<>3
    or (select count(*) from public.notifications where complaint_id=own_case)<>3 then
    raise exception 'State, history and notification did not advance together';
  end if;
  update public.complaints set is_public=true,verification_status='verified',
    public_summary='Reviewed synthetic report',public_latitude=0,public_longitude=0 where id=own_case;

  perform set_config('request.jwt.claim.sub',citizen::text,true);
  set local role authenticated;
  first_feedback := public.civic_submit_feedback_once(own_case,4,'  Good work  ',true);
  if first_feedback is distinct from public.civic_submit_feedback_once(own_case,4,'Good work',true) then
    raise exception 'Feedback retry did not return original ID';
  end if;
  begin
    perform public.civic_submit_feedback_once(own_case,3);
    raise exception 'Conflicting feedback accepted';
  exception when sqlstate 'CF409' then null;
  end;
  if first_feedback is distinct from public.civic_reopen_once(own_case,'The problem returned.',reopen_key)
    or first_feedback is distinct from public.civic_reopen_once(own_case,'The problem returned.',reopen_key) then
    raise exception 'Reopening retry did not return original ID';
  end if;
  if (select count(id) from public.notifications where complaint_id=own_case and notification_type='complaint_reopened')<>1
    or exists(select 1 from public.notifications where complaint_id=hidden_case)
    or exists(select 1 from public.complaint_status_history where complaint_id=hidden_case) then
    raise exception 'Notification or history isolation failed';
  end if;
  select support_count into support_total from public.civic_citizen_support(own_case,true);
  if support_total<>1 then raise exception 'Support addition or count failed'; end if;
  select support_count into support_total from public.civic_citizen_support(own_case,true);
  if support_total<>1 then raise exception 'Support retry duplicated data'; end if;
  select support_count into support_total from public.civic_citizen_support(own_case,false);
  if support_total<>0 then raise exception 'Support removal or count failed'; end if;
  begin
    perform public.civic_citizen_support(hidden_case);
    raise exception 'Private aggregate leaked';
  exception when sqlstate 'CG404' then null;
  end;
  if public.civic_mark_notifications_read()<>4 or public.civic_mark_notifications_read()<>0 then
    raise exception 'Notification read state count or retry failed';
  end if;
end;
$$;
rollback;
