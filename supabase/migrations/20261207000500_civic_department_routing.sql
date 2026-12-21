-- Verification recorded separately from a department's operational active flag.
alter table public.departments add column routing_approved_at timestamptz,
  add column routing_approval_source text,
  add constraint civic_department_routing_provenance check (
    (routing_approved_at is null and routing_approval_source is null) or
    (routing_approved_at is not null and isfinite(routing_approved_at)
     and routing_approval_source is not null and char_length(btrim(routing_approval_source)) between 1 and 500)
  );

create table civic_private.routing_mappings (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.complaint_categories(id) on delete restrict,
  jurisdiction_id uuid not null,
  department_id uuid not null,
  is_active boolean not null default false,
  approved_at timestamptz,
  approval_source text,
  foreign key(department_id,jurisdiction_id) references public.departments(id,jurisdiction_id) on delete restrict,
  unique(category_id,jurisdiction_id,department_id),
  check ((approved_at is null and approval_source is null) or
    (approved_at is not null and isfinite(approved_at) and approval_source is not null
     and char_length(btrim(approval_source)) between 1 and 500))
);

create table civic_private.routing_activation (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into civic_private.routing_activation(singleton) values(true);

create table civic_private.routing_events (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete restrict,
  department_id uuid,
  jurisdiction_id uuid,
  mapping_id uuid references civic_private.routing_mappings(id) on delete restrict,
  state text not null,
  reason text not null,
  actor_context text not null default session_user,
  approval_snapshot jsonb,
  created_at timestamptz not null default clock_timestamp(),
  foreign key(department_id,jurisdiction_id) references public.departments(id,jurisdiction_id) on delete restrict,
  unique(complaint_id,state,reason),
  check ((state='ASSIGNED' and department_id is not null and jurisdiction_id is not null and mapping_id is not null)
    or (state<>'ASSIGNED' and department_id is null and jurisdiction_id is null and mapping_id is null))
);
create unique index civic_routing_one_assignment on civic_private.routing_events(complaint_id) where state='ASSIGNED';
create index civic_routing_case_history on civic_private.routing_events(complaint_id,created_at,id);
create trigger civic_routing_events_append_only before update or delete or truncate on civic_private.routing_events
  for each statement execute function public.civic_preserve_history();

alter table civic_private.routing_mappings enable row level security;
alter table civic_private.routing_activation enable row level security;
alter table civic_private.routing_events enable row level security;
revoke all on civic_private.routing_mappings,civic_private.routing_activation,civic_private.routing_events
  from public,anon,authenticated,service_role;

create function civic_private.routing_reference_eligible(d public.departments,j public.jurisdictions)
returns boolean language sql stable set search_path='' as $$
  select d.is_active and d.routing_approved_at<=statement_timestamp()
    and j.is_active and j.boundary_verification_status='verified' and j.boundary is not null
$$;

create function public.civic_department_directory(
  p_jurisdiction uuid default null,p_category uuid default null,p_limit integer default 50,p_offset integer default 0
) returns table(id uuid,name text,jurisdiction_id uuid)
language plpgsql stable security definer set search_path='' as $$
begin
  perform civic_private.geospatial_citizen(false);
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 5000 then
    raise exception 'Invalid directory bounds' using errcode='22023';
  end if;
  return query select d.id,d.name,d.jurisdiction_id
    from public.departments d join public.jurisdictions j on j.id=d.jurisdiction_id
    where civic_private.routing_reference_eligible(d,j)
      and (p_jurisdiction is null or d.jurisdiction_id=p_jurisdiction)
      and (p_category is null or exists(select 1 from civic_private.routing_mappings m
        join public.complaint_categories k on k.id=m.category_id and k.is_active
        where m.department_id=d.id and m.jurisdiction_id=j.id and m.category_id=p_category
          and m.is_active and m.approved_at<=statement_timestamp()))
    order by d.name,d.id limit p_limit offset p_offset;
end;
$$;

create function civic_private.routing_decision(c public.complaints)
returns table(state text,reason text,department uuid,jurisdiction uuid,mapping uuid)
language plpgsql stable set search_path='' as $$
declare n integer; matched uuid; d_id uuid; m_id uuid;
begin
  if c.department_id is not null then
    return query select 'ALREADY_ASSIGNED'::text,
      case when exists(select 1 from public.departments d join public.jurisdictions j on j.id=d.jurisdiction_id
        join civic_private.routing_mappings m on m.department_id=d.id and m.jurisdiction_id=j.id
        join public.complaint_categories k on k.id=m.category_id and k.is_active
        where d.id=c.department_id and j.id=c.jurisdiction_id and m.category_id=c.category_id
          and civic_private.routing_reference_eligible(d,j) and m.is_active and m.approved_at<=statement_timestamp())
      then 'EXISTING_ASSIGNMENT' else 'EXISTING_ASSIGNMENT_REVIEW' end,
      c.department_id,c.jurisdiction_id,null::uuid;
    return;
  end if;
  if c.status not in ('submitted','pending','reopened') or c.verification_status='rejected' then
    return query select 'INELIGIBLE_COMPLAINT_STATE'::text,'COMPLAINT_STATE_NOT_ELIGIBLE'::text,null::uuid,null::uuid,null::uuid;
    return;
  end if;
  if not exists(select 1 from public.complaint_categories k where k.id=c.category_id and k.is_active) then
    return query select 'PENDING_MAPPING'::text,'CATEGORY_UNAVAILABLE'::text,null::uuid,null::uuid,null::uuid;
    return;
  end if;
  if c.location is null or not exists(select 1 from public.jurisdictions j where j.is_active
       and j.boundary_verification_status='verified' and j.boundary is not null) then
    return query select 'PENDING_JURISDICTION'::text,'JURISDICTION_DATA_UNAVAILABLE'::text,null::uuid,null::uuid,null::uuid;
    return;
  end if;
  select count(*)::integer,(array_agg(j.jurisdiction_id))[1] into n,matched
    from (select z.jurisdiction_id from public.identify_jurisdiction(c.latitude,c.longitude) z limit 2) j;
  if n<>1 then
    return query select case when n=0 then 'PENDING_JURISDICTION' else 'AMBIGUOUS_JURISDICTION' end,
      case when n=0 then 'NO_VERIFIED_JURISDICTION' else 'MULTIPLE_JURISDICTIONS' end,null::uuid,null::uuid,null::uuid;
    return;
  end if;
  if c.jurisdiction_id is not null and c.jurisdiction_id<>matched then
    return query select 'PENDING_JURISDICTION'::text,'JURISDICTION_MISMATCH'::text,null::uuid,null::uuid,null::uuid;
    return;
  end if;
  select count(*)::integer,(array_agg(q.department_id))[1],(array_agg(q.id))[1] into n,d_id,m_id
  from (select m.id,m.department_id from civic_private.routing_mappings m
    join public.departments d on d.id=m.department_id and d.jurisdiction_id=m.jurisdiction_id
    join public.jurisdictions j on j.id=m.jurisdiction_id
    where m.category_id=c.category_id and j.id=matched and m.is_active and m.approved_at<=statement_timestamp()
      and civic_private.routing_reference_eligible(d,j) limit 2) q;
  if n=0 then
    if exists(select 1 from civic_private.routing_mappings m where m.category_id=c.category_id
        and m.jurisdiction_id=matched and m.is_active and m.approved_at<=statement_timestamp()) then
      return query select 'DEPARTMENT_INELIGIBLE'::text,'DEPARTMENT_NOT_ELIGIBLE'::text,null::uuid,null::uuid,null::uuid;
    else
      return query select 'PENDING_MAPPING'::text,'NO_APPROVED_MAPPING'::text,null::uuid,null::uuid,null::uuid;
    end if;
  elsif n>1 then
    return query select 'AMBIGUOUS_MAPPING'::text,'MULTIPLE_ELIGIBLE_DEPARTMENTS'::text,null::uuid,null::uuid,null::uuid;
  elsif not exists(select 1 from civic_private.routing_activation a where a.singleton and a.enabled) then
    return query select 'ROUTING_DISABLED'::text,'ROUTING_NOT_ENABLED'::text,null::uuid,null::uuid,null::uuid;
  else
    return query select 'ELIGIBLE'::text,'VERIFIED_UNIQUE_MAPPING'::text,d_id,matched,m_id;
  end if;
end;
$$;

create function civic_private.routing_owned_case(case_id uuid)
returns public.complaints language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=civic_private.geospatial_citizen(false); c public.complaints%rowtype;
begin
  select q.* into c from public.complaints q where q.id=case_id and q.citizen_id=actor;
  if not found then raise exception 'Complaint not found' using errcode='CG404'; end if;
  return c;
end;
$$;

create function public.civic_complaint_routing(case_id uuid)
returns table(state text,reason text,department_id uuid,department_name text)
language sql stable security definer set search_path='' as $$
  select r.state,r.reason,d.id,d.name from civic_private.routing_decision(civic_private.routing_owned_case(case_id)) r
  left join public.departments d on d.id=r.department
    and exists(select 1 from public.jurisdictions j where j.id=d.jurisdiction_id and civic_private.routing_reference_eligible(d,j))
$$;

create function public.civic_complaint_routing_history(case_id uuid,p_limit integer default 50,p_offset integer default 0)
returns table(id uuid,state text,reason text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  perform civic_private.routing_owned_case(case_id);
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 5000 then
    raise exception 'Invalid history bounds' using errcode='22023';
  end if;
  return query select e.id,e.state,e.reason,e.created_at from civic_private.routing_events e
    where e.complaint_id=case_id order by e.created_at,e.id limit p_limit offset p_offset;
end;
$$;

-- Database owner only. No API grant or runtime caller is introduced.
create function civic_private.assign_department(case_id uuid)
returns table(state text,reason text)
language plpgsql volatile security definer set search_path='' as $$
declare c public.complaints%rowtype; r record;
begin
  -- Protect against inserted competing mappings/boundaries and reference updates.
  -- Future activation must retain this lock order and use READ COMMITTED so the
  -- subsequent selection sees reference changes committed before lock acquisition.
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Routing requires READ COMMITTED' using errcode='25000';
  end if;
  lock table civic_private.routing_activation in share mode;
  if not exists(select 1 from civic_private.routing_activation a where a.singleton and a.enabled) then
    return query select 'ROUTING_DISABLED'::text,'ROUTING_NOT_ENABLED'::text;
    return;
  end if;
  lock table public.complaint_categories,public.jurisdictions,public.departments,civic_private.routing_mappings in share mode;
  select q.* into c from public.complaints q where q.id=case_id for no key update;
  if not found then raise exception 'Complaint not found' using errcode='CG404'; end if;
  select * into strict r from civic_private.routing_decision(c);
  if r.state='ALREADY_ASSIGNED' then return query select r.state,r.reason; return; end if;
  if r.state<>'ELIGIBLE' then
    insert into civic_private.routing_events(complaint_id,state,reason) values(case_id,r.state,r.reason)
      on conflict do nothing;
    return query select r.state,r.reason;
    return;
  end if;
  update public.complaints q set department_id=r.department,jurisdiction_id=r.jurisdiction,routing_status='assigned'
    where q.id=case_id;
  insert into civic_private.routing_events(complaint_id,department_id,jurisdiction_id,mapping_id,state,reason,approval_snapshot)
    select case_id,r.department,r.jurisdiction,r.mapping,'ASSIGNED','VERIFIED_UNIQUE_MAPPING',
      jsonb_build_object('mappingSource',m.approval_source,'mappingApprovedAt',m.approved_at,
        'departmentSource',d.routing_approval_source,'departmentApprovedAt',d.routing_approved_at,
        'boundarySource',j.boundary_source,'boundaryVersion',j.boundary_version,'boundaryVerifiedAt',j.boundary_verified_at)
    from civic_private.routing_mappings m join public.departments d on d.id=m.department_id
      join public.jurisdictions j on j.id=m.jurisdiction_id where m.id=r.mapping;
  if not found then raise exception 'Routing provenance unavailable'; end if;
  return query select 'ASSIGNED'::text,'VERIFIED_UNIQUE_MAPPING'::text;
end;
$$;

revoke all on function civic_private.routing_reference_eligible(public.departments,public.jurisdictions),
  civic_private.routing_decision(public.complaints),civic_private.routing_owned_case(uuid),
  civic_private.assign_department(uuid) from public,anon,authenticated,service_role;
revoke all on function public.civic_department_directory(uuid,uuid,integer,integer),
  public.civic_complaint_routing(uuid),public.civic_complaint_routing_history(uuid,integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.civic_department_directory(uuid,uuid,integer,integer),
  public.civic_complaint_routing(uuid),public.civic_complaint_routing_history(uuid,integer,integer) to authenticated;
