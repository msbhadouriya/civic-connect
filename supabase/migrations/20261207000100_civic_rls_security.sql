-- Role context and narrowly scoped RLS helpers.
create schema civic_private;
revoke all on schema civic_private from public, anon, authenticated;
grant usage on schema civic_private to authenticated, service_role;

create function civic_private.verified_uid() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u
  where u.id = auth.uid() and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= statement_timestamp());
$$;

create function civic_private.owns_complaint(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.complaints c where c.id=target and c.citizen_id=civic_private.verified_uid()
  );
$$;

create function civic_private.require_active_citizen() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare caller uuid;
begin
  select p.id into caller from public.profiles p
  where p.id=civic_private.verified_uid() and p.role='citizen' and p.account_status='active'
  for share;
  if not found then raise exception 'Active citizen required' using errcode='42501'; end if;
  return caller;
end;
$$;

create function civic_private.is_active_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p
    where p.id=civic_private.verified_uid() and p.role='admin' and p.account_status='active');
$$;
revoke all on all functions in schema civic_private from public, anon, authenticated, service_role;
grant execute on function civic_private.verified_uid(),civic_private.owns_complaint(uuid) to authenticated;
grant execute on function civic_private.is_active_admin() to service_role;

alter policy "Read own profile" on public.profiles using (id=(select civic_private.verified_uid()));
alter policy "Update own active profile" on public.profiles
  using (id=(select civic_private.verified_uid()) and account_status='active')
  with check (id=(select civic_private.verified_uid()) and account_status='active');

-- Reference and private reads. No direct complaint, media, timeline, notification, feedback or support writes.
grant select (id,name,slug,description,icon,is_active) on public.complaint_categories to authenticated;
create policy "Citizen read scope" on public.complaint_categories for select to authenticated
  using (is_active and (select civic_private.verified_uid()) is not null);

grant select (id,name,jurisdiction_type,state,district,city,ward_number,parent_jurisdiction_id) on public.jurisdictions to authenticated;
create policy "Citizen read scope" on public.jurisdictions for select to authenticated
  using (is_active and boundary_verification_status='verified' and (select civic_private.verified_uid()) is not null);

grant select (id,name,department_code,description,jurisdiction_id,is_active) on public.departments to authenticated;
create policy "Citizen read scope" on public.departments for select to authenticated
  using (is_active and (select civic_private.verified_uid()) is not null);

grant select (id,complaint_number,category_id,department_id,jurisdiction_id,title,description,status,priority,latitude,longitude,location_address,landmark,reported_at,submitted_at,resolved_at,created_at,updated_at) on public.complaints to authenticated;
create policy "Citizen read scope" on public.complaints for select to authenticated
  using (citizen_id=(select civic_private.verified_uid()));

grant select (id,complaint_id,media_type,evidence_type,mime_type,file_size,captured_at,created_at) on public.complaint_media to authenticated;
create policy "Citizen read scope" on public.complaint_media for select to authenticated
  using (uploaded_by=(select civic_private.verified_uid()) and evidence_type in ('initial_report','additional_evidence') and civic_private.owns_complaint(complaint_id));

grant select (id,complaint_id,previous_status,new_status,created_at) on public.complaint_status_history to authenticated;
create policy "Citizen read scope" on public.complaint_status_history for select to authenticated
  using (civic_private.owns_complaint(complaint_id));

grant select (id,complaint_id,notification_type,title,message,is_read,read_at,created_at) on public.notifications to authenticated;
create policy "Citizen read scope" on public.notifications for select to authenticated
  using (user_id=(select civic_private.verified_uid()));

grant select (id,complaint_id,rating,comments,resolution_confirmed,reopen_requested,reopen_reason,created_at,updated_at) on public.feedback to authenticated;
create policy "Citizen read scope" on public.feedback for select to authenticated
  using (citizen_id=(select civic_private.verified_uid()));

grant select (id,complaint_id,created_at) on public.complaint_supports to authenticated;
create policy "Citizen read scope" on public.complaint_supports for select to authenticated
  using (citizen_id=(select civic_private.verified_uid()));

-- Public map coordinates are independently approved and never derived from private coordinates.
alter table public.complaints
  add column public_summary text check (public_summary is null or char_length(btrim(public_summary)) between 1 and 160),
  add column public_latitude numeric(5,2) check (public_latitude between -90 and 90),
  add column public_longitude numeric(5,2) check (public_longitude between -180 and 180),
  add column public_location extensions.geography(Point,4326) generated always as (
    extensions.st_setsrid(extensions.st_makepoint(public_longitude::double precision,public_latitude::double precision),4326)::extensions.geography
  ) stored,
  add constraint civic_public_coordinate_pair check ((public_latitude is null)=(public_longitude is null)),
  add column resolution_cycle_id uuid;

create index civic_public_complaint_location_idx on public.complaints using gist(public_location)
  where is_public and verification_status='verified' and public_summary is not null
    and status in ('submitted','pending','in_progress','reopened') and public_location is not null;

alter table public.feedback add column resolution_cycle_id uuid,
  add constraint civic_feedback_one_per_resolution unique(complaint_id,resolution_cycle_id);

-- Preserve legacy feedback without retroactively attributing it to an unproven resolution cycle.
update public.complaints set resolution_cycle_id=gen_random_uuid() where status='resolved';

create function civic_private.manage_resolution_cycle() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status='resolved' and old.status is distinct from new.status then
    new.resolution_cycle_id:=gen_random_uuid();
  elsif new.status<>'resolved' then
    new.resolution_cycle_id:=null;
  else
    new.resolution_cycle_id:=old.resolution_cycle_id;
  end if;
  return new;
end;
$$;
revoke all on function civic_private.manage_resolution_cycle() from public, anon, authenticated, service_role;
create trigger civic_resolution_cycle before update of status,resolution_cycle_id on public.complaints
  for each row execute function civic_private.manage_resolution_cycle();
alter table public.complaints add constraint civic_resolved_has_cycle
  check ((status='resolved')=(resolution_cycle_id is not null));

create function civic_private.lock_resolved_complaint(target uuid, caller uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cycle uuid;
begin
  -- Lock the whole complaint row so feedback, reopening, and trusted status updates serialize.
  select c.resolution_cycle_id into cycle from public.complaints c
  where c.id=target and c.citizen_id=caller and c.status='resolved' and c.verification_status <> 'rejected' for update;
  if not found then raise exception 'Complaint unavailable or ineligible' using errcode='42501'; end if;
  return cycle;
end;
$$;
revoke all on function civic_private.lock_resolved_complaint(uuid,uuid) from public, anon, authenticated, service_role;

create function public.civic_mark_notifications_read(p_notification_id uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare caller uuid := civic_private.require_active_citizen(); changed integer;
begin
  update public.notifications n set is_read=true,read_at=greatest(statement_timestamp(),n.created_at)
  where n.user_id=caller and not n.is_read and (p_notification_id is null or n.id=p_notification_id);
  get diagnostics changed=row_count;
  return changed;
end;
$$;

create function public.civic_set_complaint_support(p_complaint_id uuid,p_supported boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare caller uuid := civic_private.require_active_citizen();
begin
  if p_complaint_id is null or p_supported is null then raise exception 'Invalid support parameters' using errcode='22023'; end if;
  if p_supported then
    perform 1 from public.complaints c where c.id=p_complaint_id and c.is_public
      and c.verification_status='verified' and c.public_summary is not null
      and c.status in ('submitted','pending','in_progress','reopened') for share;
    if not found then raise exception 'Complaint unavailable or ineligible' using errcode='42501'; end if;
    insert into public.complaint_supports(complaint_id,citizen_id) values(p_complaint_id,caller)
      on conflict (complaint_id,citizen_id) do nothing;
  else
    delete from public.complaint_supports s where s.complaint_id=p_complaint_id and s.citizen_id=caller;
  end if;
  return p_supported;
end;
$$;

create function public.civic_submit_feedback(p_complaint_id uuid,p_rating integer,p_comments text default null,p_resolution_confirmed boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare caller uuid := civic_private.require_active_citizen(); cycle uuid; result uuid;
begin
  if p_rating is null or p_rating not between 1 and 5 or char_length(p_comments)>2000 or p_resolution_confirmed is null then
    raise exception 'Invalid feedback parameters' using errcode='22023';
  end if;
  cycle:=civic_private.lock_resolved_complaint(p_complaint_id,caller);
  insert into public.feedback(complaint_id,citizen_id,rating,comments,resolution_confirmed,resolution_cycle_id)
    values(p_complaint_id,caller,p_rating,nullif(btrim(p_comments),''),p_resolution_confirmed,cycle)
    returning id into result;
  return result;
end;
$$;

create function public.civic_reopen_complaint(p_complaint_id uuid,p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare caller uuid := civic_private.require_active_citizen(); cycle uuid; result uuid;
begin
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000 then
    raise exception 'Provide a reopening reason of 5 to 1000 characters' using errcode='22023';
  end if;
  cycle:=civic_private.lock_resolved_complaint(p_complaint_id,caller);
  insert into public.feedback(complaint_id,citizen_id,resolution_cycle_id,reopen_requested,reopen_reason)
    values(p_complaint_id,caller,cycle,true,btrim(p_reason))
    on conflict (complaint_id,resolution_cycle_id) do update set
      reopen_requested=true,reopen_reason=excluded.reopen_reason,resolution_confirmed=false
    returning id into result;
  update public.complaints set status='reopened' where id=p_complaint_id;
  return result;
end;
$$;

-- Public-facing queries return only this reviewed projection. No private-distance or raw point predicates.
create function public.civic_public_issues(
  p_limit integer default 50,p_offset integer default 0
) returns table(complaint_id uuid,category_id uuid,status public.complaint_status,summary text,
  approximate_latitude numeric,approximate_longitude numeric,reporting_date date,support_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if civic_private.verified_uid() is null then raise exception 'Verified identity required' using errcode='42501'; end if;
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 10000 then
    raise exception 'Invalid pagination' using errcode='22023';
  end if;
  return query select c.id,c.category_id,c.status,c.public_summary,c.public_latitude,c.public_longitude,
    (c.reported_at at time zone 'UTC')::date,(select count(*) from public.complaint_supports s where s.complaint_id=c.id)
    from public.complaints c where c.is_public and c.verification_status='verified' and c.public_summary is not null
      and c.status in ('submitted','pending','in_progress','reopened')
    order by c.reported_at desc,c.id limit p_limit offset p_offset;
end;
$$;

create function public.civic_public_nearby_issues(
  p_latitude double precision,p_longitude double precision,p_radius_metres double precision default 2000,
  p_limit integer default 50,p_offset integer default 0
) returns table(complaint_id uuid,category_id uuid,status public.complaint_status,summary text,
  approximate_latitude numeric,approximate_longitude numeric,reporting_date date,support_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare origin extensions.geography;
begin
  if civic_private.verified_uid() is null then raise exception 'Verified identity required' using errcode='42501'; end if;
  origin:=public.civic_geo_point(p_latitude,p_longitude);
  if origin is null or p_radius_metres is null or not (p_radius_metres>0 and p_radius_metres<=10000)
     or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 10000 then
    raise exception 'Invalid nearby search parameters' using errcode='22023';
  end if;
  return query select c.id,c.category_id,c.status,c.public_summary,c.public_latitude,c.public_longitude,
    (c.reported_at at time zone 'UTC')::date,(select count(*) from public.complaint_supports s where s.complaint_id=c.id)
    from public.complaints c where c.is_public and c.verification_status='verified' and c.public_summary is not null
      and c.status in ('submitted','pending','in_progress','reopened') and c.public_location is not null
      and extensions.st_dwithin(c.public_location,origin,p_radius_metres,true)
    order by extensions.st_distance(c.public_location,origin,true),c.id limit p_limit offset p_offset;
end;
$$;

-- Privileged caller contract for the future backend. Triggers validate and append history.
create function public.civic_transition_complaint(p_complaint_id uuid,p_expected public.complaint_status,p_next public.complaint_status) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_expected is null or p_next is null or p_expected=p_next then
    raise exception 'Invalid transition parameters' using errcode='22023';
  end if;
  update public.complaints set status=p_next where id=p_complaint_id and status=p_expected;
  return found;
end;
$$;
revoke all on function public.civic_mark_notifications_read(uuid) from public, anon, authenticated, service_role;
grant execute on function public.civic_mark_notifications_read(uuid) to authenticated;
revoke all on function public.civic_set_complaint_support(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.civic_set_complaint_support(uuid,boolean) to authenticated;
revoke all on function public.civic_submit_feedback(uuid,integer,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.civic_submit_feedback(uuid,integer,text,boolean) to authenticated;
revoke all on function public.civic_reopen_complaint(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.civic_reopen_complaint(uuid,text) to authenticated;
revoke all on function public.civic_public_issues(integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.civic_public_issues(integer,integer) to authenticated;
revoke all on function public.civic_public_nearby_issues(double precision,double precision,double precision,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.civic_public_nearby_issues(double precision,double precision,double precision,integer,integer) to authenticated;
revoke all on function public.civic_transition_complaint(uuid,public.complaint_status,public.complaint_status) from public, anon, authenticated, service_role;
grant execute on function public.civic_transition_complaint(uuid,public.complaint_status,public.complaint_status) to service_role;


create or replace function public.civic_avatar_may_delete(object_path text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  citizen uuid := civic_private.verified_uid();
  current_path text;
begin
  if public.civic_avatar_path_matches(citizen, object_path) is distinct from true then
    return false;
  end if;
  select avatar_path into current_path from public.profiles
    where id = citizen and account_status = 'active' for update;
  return found and current_path is distinct from object_path;
end;
$$;

create or replace function public.civic_set_avatar(expected_path text default null, new_path text default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  citizen uuid := civic_private.verified_uid();
  current_path text;
begin
  if citizen is null then return false; end if;
  select avatar_path into current_path from public.profiles
    where id = citizen and account_status = 'active' for update;
  if not found or current_path is distinct from expected_path then return false; end if;
  if new_path is not null then
    if public.civic_avatar_path_matches(citizen, new_path) is distinct from true then return false; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'avatars'
        and o.name = new_path and o.owner_id = citizen::text) then return false; end if;
  end if;
  update public.profiles set avatar_path = new_path where id = citizen;
  return true;
end;
$$;
