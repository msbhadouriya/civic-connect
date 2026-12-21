create function public.civic_submit_feedback_once(
  p_complaint_id uuid, p_rating integer, p_comments text default null, p_resolution_confirmed boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := civic_private.require_active_citizen();
  cycle uuid;
  prior public.feedback%rowtype;
begin
  if p_rating is null or p_rating not between 1 and 5 or char_length(p_comments)>2000 or p_resolution_confirmed is null then
    raise exception 'Invalid feedback' using errcode='22023';
  end if;
  cycle := civic_private.lock_resolved_complaint(p_complaint_id,caller);
  select * into prior from public.feedback where complaint_id=p_complaint_id and resolution_cycle_id=cycle;
  if found then
    if (prior.rating,prior.comments,prior.resolution_confirmed)
      is distinct from (p_rating,nullif(btrim(p_comments),''),p_resolution_confirmed) then
      raise exception 'Feedback already submitted' using errcode='CF409';
    end if;
    return prior.id;
  end if;
  return public.civic_submit_feedback(p_complaint_id,p_rating,p_comments,p_resolution_confirmed);
end;
$$;

create function public.civic_citizen_support(case_id uuid, supported boolean default null)
returns table (support_count bigint, viewer_supports boolean)
language plpgsql security definer set search_path = '' as $$
declare caller uuid;
begin
  if supported is null then
    caller := civic_private.geospatial_citizen(false);
  else
    caller := civic_private.require_active_citizen();
    perform 1 from public.complaints c where c.id=case_id and c.is_public and c.verification_status='verified'
      and c.public_summary is not null and c.status in ('submitted','pending','in_progress','reopened') for share;
    if not found then raise exception 'Complaint unavailable' using errcode='CG404'; end if;
    perform public.civic_set_complaint_support(case_id,supported);
  end if;
  return query
    select count(s.id),coalesce(bool_or(s.citizen_id=caller),false)
      from public.complaints c left join public.complaint_supports s on s.complaint_id=c.id
      where c.id=case_id and c.is_public and c.verification_status='verified'
        and c.public_summary is not null and c.status in ('submitted','pending','in_progress','reopened')
      group by c.id;
  if not found then raise exception 'Complaint unavailable' using errcode='CG404'; end if;
end;
$$;

create table civic_private.reopen_operations (
  citizen_id uuid not null,
  complaint_id uuid not null,
  operation_id uuid not null,
  feedback_id uuid not null references public.feedback(id),
  primary key (citizen_id,complaint_id,operation_id),
  foreign key (complaint_id,citizen_id) references public.complaints(id,citizen_id)
);
alter table civic_private.reopen_operations enable row level security;
revoke all on civic_private.reopen_operations from public,anon,authenticated,service_role;

create function public.civic_reopen_once(case_id uuid, reason text, operation uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := civic_private.require_active_citizen();
  result uuid;
  prior_reason text;
  current_status public.complaint_status;
begin
  if operation is null or reason is null or char_length(btrim(reason)) not between 5 and 1000 then
    raise exception 'Invalid reopening request' using errcode='22023';
  end if;
  select c.status into current_status from public.complaints c
    where c.id=case_id and c.citizen_id=caller for update;
  if not found then raise exception 'Complaint unavailable' using errcode='CG404'; end if;
  select f.id,f.reopen_reason into result,prior_reason from civic_private.reopen_operations r
    join public.feedback f on f.id=r.feedback_id
    where r.citizen_id=caller and r.complaint_id=case_id and r.operation_id=operation;
  if found then
    if prior_reason is distinct from btrim(reason) then raise exception 'Operation already used' using errcode='CF409'; end if;
    return result;
  end if;
  if current_status <> 'resolved' then raise exception 'Complaint is not eligible' using errcode='CF409'; end if;
  result := public.civic_reopen_complaint(case_id,reason);
  insert into civic_private.reopen_operations values(caller,case_id,operation,result);
  return result;
end;
$$;

revoke all on function public.civic_submit_feedback_once(uuid,integer,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.civic_submit_feedback_once(uuid,integer,text,boolean) to authenticated;
revoke all on function public.civic_citizen_support(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.civic_citizen_support(uuid,boolean) to authenticated;
revoke all on function public.civic_reopen_once(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.civic_reopen_once(uuid,text,uuid) to authenticated;
