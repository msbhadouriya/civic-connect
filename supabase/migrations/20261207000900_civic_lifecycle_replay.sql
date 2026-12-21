alter table civic_private.lifecycle_operations add column applied boolean not null default true;

create or replace function civic_private.transition_once(
  case_id uuid, operation uuid, expected public.complaint_status, target public.complaint_status
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  prior civic_private.lifecycle_operations%rowtype;
  current_status public.complaint_status;
  changed boolean;
begin
  if case_id is null or operation is null or expected is null or target is null
    or expected=target or target='reopened' then
    raise exception 'Invalid lifecycle parameters' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('civic:lifecycle:' || operation::text, 0));
  select * into prior from civic_private.lifecycle_operations where operation_id=operation;
  if found then
    if (prior.complaint_id,prior.expected_status,prior.next_status) is distinct from (case_id,expected,target) then
      raise exception 'Operation already used' using errcode='CF409';
    end if;
    return prior.applied;
  end if;
  select c.status into current_status from public.complaints c where c.id=case_id for update;
  if not found then raise exception 'Complaint unavailable' using errcode='CG404'; end if;
  changed := current_status=expected and public.civic_transition_complaint(case_id,expected,target);
  insert into civic_private.lifecycle_operations(operation_id,complaint_id,expected_status,next_status,applied)
    values(operation,case_id,expected,target,changed);
  return changed;
end;
$$;
