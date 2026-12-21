create table civic_private.lifecycle_operations (
  operation_id uuid primary key,
  complaint_id uuid not null references public.complaints(id),
  expected_status public.complaint_status not null,
  next_status public.complaint_status not null,
  created_at timestamptz not null default statement_timestamp()
);

alter table civic_private.lifecycle_operations enable row level security;
revoke all on civic_private.lifecycle_operations from public, anon, authenticated, service_role;

create function civic_private.transition_once(
  case_id uuid, operation uuid, expected public.complaint_status, target public.complaint_status
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  prior civic_private.lifecycle_operations%rowtype;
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
    return true;
  end if;
  if not public.civic_transition_complaint(case_id,expected,target) then return false; end if;
  insert into civic_private.lifecycle_operations(operation_id,complaint_id,expected_status,next_status)
    values(operation,case_id,expected,target);
  return true;
end;
$$;

revoke all on function civic_private.transition_once(uuid,uuid,public.complaint_status,public.complaint_status)
  from public, anon, authenticated, service_role;
