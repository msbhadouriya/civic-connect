-- Keep private review notes separate from citizen-facing reasons and resolution messages.
create function public.civic_admin_case_review(
  reference text, operation text default 'read', expected timestamptz default null,
  detail text default null, notes text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  state jsonb;
  case_id uuid;
  metadata jsonb;
begin
  if civic_private.is_active_admin() is not true then raise insufficient_privilege; end if;
  if length(notes)>500 then raise invalid_parameter_value; end if;
  -- The original RPC locks the complaint and checks every transition.
  if operation='dispatch' then
    state:=public.civic_admin_review(reference);
    if expected is distinct from (state->>'version')::timestamptz then
      raise exception 'Reload complaint' using errcode='40001';
    end if;
    if state->>'status' not in ('submitted','pending','reopened') then raise invalid_parameter_value; end if;
    if state->>'verification' is distinct from 'verified' or state->>'status'='reopened' then
      state:=public.civic_admin_review(reference,'verify',expected);
    end if;
    if state->>'department' is null or
       (not (state->>'routed')::boolean and nullif(btrim(detail),'') is not null
        and btrim(detail) is distinct from state->>'department') then
      state:=public.civic_admin_review(reference,'assign',(state->>'version')::timestamptz,detail);
    end if;
    state:=public.civic_admin_review(reference,'start',(state->>'version')::timestamptz);
  else
    state:=public.civic_admin_review(reference,operation,expected,detail);
  end if;
  case_id:=(state->>'id')::uuid;
  if operation<>'read' and notes is not null then
    insert into civic_private.admin_reviews(complaint_id,reviewer,action,detail)
      values(case_id,auth.uid(),'review_note',nullif(btrim(notes),''));
  end if;
  select jsonb_build_object('citizen',p.full_name,'submitted_at',c.submitted_at,
    'remarks',(select r.detail from civic_private.admin_reviews r
      where r.complaint_id=c.id and r.action='review_note' order by r.id desc limit 1))
    into metadata from public.complaints c left join public.profiles p on p.id=c.citizen_id
    where c.id=case_id;
  return state || metadata;
end;
$$;
revoke all on function public.civic_admin_case_review(text,text,timestamptz,text,text) from public,anon,authenticated,service_role;
grant execute on function public.civic_admin_case_review(text,text,timestamptz,text,text) to authenticated;
