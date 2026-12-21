-- Narrow citizen-facing wrappers keep raw spatial functions service-only.
create function civic_private.geospatial_citizen(active_required boolean)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare actor uuid := civic_private.verified_uid();
begin
  if not exists(select 1 from public.profiles p where p.id=actor and p.role='citizen'
    and (not active_required or p.account_status='active')) then
    raise exception 'Citizen access required' using errcode='42501';
  end if;
  return actor;
end;
$$;
revoke all on function civic_private.geospatial_citizen(boolean) from public,anon,authenticated,service_role;

create function public.civic_geo_distance(
  origin_lat double precision,origin_lng double precision,destination_lat double precision,destination_lng double precision
) returns double precision language plpgsql stable security definer set search_path='' as $$
begin
  perform civic_private.geospatial_citizen(false);
  if origin_lat is null or origin_lng is null or destination_lat is null or destination_lng is null then
    raise exception 'Coordinate pairs required' using errcode='22023';
  end if;
  return public.calculate_distance_meters(origin_lat,origin_lng,destination_lat,destination_lng);
end;
$$;

create function public.civic_geo_public_candidates(case_id uuid)
returns table(assessment text, public_id uuid, category_id uuid)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := civic_private.geospatial_citizen(true);
        target public.complaints%rowtype;
begin
  select c.* into target from public.complaints c where c.id=case_id and c.citizen_id=actor;
  if not found then raise exception 'Complaint not found' using errcode='CG404'; end if;
  if target.location is null or target.status not in ('submitted','pending','in_progress','reopened') then
    return query select 'UNAVAILABLE'::text,null::uuid,null::uuid;
    return;
  end if;

  -- Candidate inclusion and order use independently approved coarse points only.
  return query
    select 'POTENTIAL_MATCHES'::text,c.id,c.category_id
    from public.complaints c where c.id<>target.id and c.category_id=target.category_id
      and c.is_public and c.verification_status='verified' and c.public_summary is not null
      and c.status in ('submitted','pending','in_progress','reopened') and c.public_location is not null
      and c.reported_at >= statement_timestamp()-interval '30 days'
      and extensions.st_dwithin(c.public_location,target.location,100,true)
    order by extensions.st_distance(c.public_location,target.location,true),c.id limit 20;
  if not found then
    return query select 'NO_PUBLIC_MATCHES_FOUND'::text,null::uuid,null::uuid;
  end if;
end;
$$;

create function public.civic_geo_complaint_jurisdiction(case_id uuid)
returns table(result text, jurisdiction_id uuid, jurisdiction_name text)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := civic_private.geospatial_citizen(false);
        target public.complaints%rowtype;
        matches integer; matched_id uuid; matched_name text;
begin
  select c.* into target from public.complaints c where c.id=case_id and c.citizen_id=actor;
  if not found then raise exception 'Complaint not found' using errcode='CG404'; end if;
  if target.location is null or not exists(select 1 from public.jurisdictions j
      where j.is_active and j.boundary_verification_status='verified' and j.boundary is not null) then
    return query select 'UNAVAILABLE'::text,null::uuid,null::text;
    return;
  end if;

  select count(*)::integer,(array_agg(j.jurisdiction_id))[1],(array_agg(j.name))[1]
    into matches,matched_id,matched_name
    from (select j.* from public.identify_jurisdiction(target.latitude,target.longitude) j limit 2) j;
  return query select case matches when 0 then 'NOT_FOUND' when 1 then 'MATCHED' else 'AMBIGUOUS' end,
    case when matches=1 then matched_id end, case when matches=1 then matched_name end;
end;
$$;
revoke all on function public.civic_geo_distance(double precision,double precision,double precision,double precision) from public,anon,authenticated,service_role;
revoke all on function public.civic_geo_public_candidates(uuid),public.civic_geo_complaint_jurisdiction(uuid) from public,anon,authenticated,service_role;
grant execute on function public.civic_geo_distance(double precision,double precision,double precision,double precision),
  public.civic_geo_public_candidates(uuid),public.civic_geo_complaint_jurisdiction(uuid) to authenticated;
