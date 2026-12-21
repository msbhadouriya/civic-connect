-- WGS 84 infrastructure. Reuse the audited extensions schema; never relocate PostGIS.
create extension if not exists postgis with schema extensions;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid=e.extnamespace
    where e.extname='postgis' and n.nspname='extensions'
  ) then
    raise exception 'Expected PostGIS in extensions; review existing dependencies before proceeding';
  end if;
end;
$$;

-- The existing range and pair constraints apply to the source coordinates.
-- PostgreSQL orders NaN above finite values, so the existing BETWEEN checks reject it and infinities.
alter table public.complaints add column location extensions.geography(Point, 4326)
  generated always as (
    extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
  ) stored;
alter table public.profiles add column preferred_location extensions.geography(Point, 4326)
  generated always as (
    extensions.st_setsrid(extensions.st_makepoint(preferred_longitude, preferred_latitude), 4326)::extensions.geography
  ) stored;

alter table public.jurisdictions
  add column boundary extensions.geometry(MultiPolygon, 4326),
  add column boundary_source text,
  add column boundary_source_url text,
  add column boundary_verified_at timestamptz,
  add column boundary_version text,
  add column boundary_verification_status text not null default 'unverified',
  add column boundary_license text,
  add column boundary_original_crs text,
  add column boundary_imported_at timestamptz,
  add constraint civic_boundary_verification_status
    check (boundary_verification_status in ('unverified', 'verified', 'rejected')),
  add constraint civic_boundary_valid
    check (boundary is null or (
      not extensions.st_isempty(boundary)
      and extensions.st_isvalid(boundary)
      and extensions.st_xmin(extensions.box3d(boundary)) >= -180
      and extensions.st_xmax(extensions.box3d(boundary)) <= 180
      and extensions.st_ymin(extensions.box3d(boundary)) >= -90
      and extensions.st_ymax(extensions.box3d(boundary)) <= 90
    )),
  add constraint civic_boundary_verified_provenance
    check (
      (boundary_verified_at is null or isfinite(boundary_verified_at))
      and (boundary_imported_at is null or isfinite(boundary_imported_at))
      and ((boundary_verification_status = 'verified') = (boundary_verified_at is not null))
      and (boundary_verification_status <> 'verified' or (
        boundary is not null and boundary_imported_at is not null
        and boundary_verified_at >= boundary_imported_at
        and coalesce(btrim(boundary_source), '') <> ''
        and coalesce(btrim(boundary_version), '') <> ''
        and coalesce(btrim(boundary_license), '') <> ''
        and coalesce(btrim(boundary_original_crs), '') <> ''
      ))
    );

create index complaints_location_gist_idx on public.complaints using gist (location)
  where location is not null;
create index jurisdictions_boundary_gist_idx on public.jurisdictions using gist (boundary)
  where is_active and boundary_verification_status = 'verified' and boundary is not null;

create function public.civic_geo_point(latitude double precision, longitude double precision)
returns extensions.geography
language plpgsql immutable security invoker set search_path = '' as $$
begin
  if latitude is null and longitude is null then return null; end if;
  if latitude is null or longitude is null
    or not (latitude between -90 and 90) or not (longitude between -180 and 180) then
    raise exception 'Supply a complete finite WGS 84 coordinate pair' using errcode = '22023';
  end if;
  return extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography;
end;
$$;

create function public.calculate_distance_meters(
  p_first_latitude double precision, p_first_longitude double precision,
  p_second_latitude double precision, p_second_longitude double precision
) returns double precision
language sql immutable security invoker set search_path = '' as $$
  select extensions.st_distance(
    public.civic_geo_point(p_first_latitude, p_first_longitude),
    public.civic_geo_point(p_second_latitude, p_second_longitude), true
  );
$$;

create function public.find_nearby_complaints(
  p_latitude double precision, p_longitude double precision,
  p_radius_metres double precision default 2000, p_category_id uuid default null,
  p_status public.complaint_status default null, p_limit integer default 50, p_offset integer default 0
) returns table (
  complaint_id uuid, category_id uuid, status public.complaint_status,
  approximate_latitude numeric, approximate_longitude numeric, distance_metres double precision
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  origin extensions.geography := public.civic_geo_point(p_latitude, p_longitude);
begin
  if origin is null or p_radius_metres is null or not (p_radius_metres > 0 and p_radius_metres <= 10000)
    or p_limit is null or p_limit not between 1 and 100
    or p_offset is null or p_offset not between 0 and 10000
    or (p_status is not null and p_status not in ('submitted','pending','in_progress','reopened')) then
    raise exception 'Invalid nearby search criteria' using errcode = '22023';
  end if;

  return query
    select c.id, c.category_id, c.status, round(c.latitude::numeric, 3), round(c.longitude::numeric, 3),
      extensions.st_distance(c.location, origin, true) as metres
    from public.complaints c
    where c.is_public and c.location is not null
      and c.status in ('submitted','pending','in_progress','reopened')
      and (p_category_id is null or c.category_id = p_category_id)
      and (p_status is null or c.status = p_status)
      and extensions.st_dwithin(c.location, origin, p_radius_metres, true)
    order by metres, c.id limit p_limit offset p_offset;
end;
$$;

create function public.find_duplicate_candidates(
  p_latitude double precision, p_longitude double precision, p_category_id uuid,
  p_radius_metres double precision default 100, p_exclude_complaint_id uuid default null,
  p_reported_from timestamptz default null, p_reported_to timestamptz default null, p_limit integer default 20
) returns table (
  complaint_id uuid, category_id uuid, status public.complaint_status,
  distance_metres double precision, reported_at timestamptz
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  origin extensions.geography := public.civic_geo_point(p_latitude, p_longitude);
  through_at timestamptz := coalesce(p_reported_to, statement_timestamp());
  from_at timestamptz := coalesce(p_reported_from, through_at - interval '30 days');
begin
  if origin is null or p_category_id is null or p_radius_metres is null
    or not (p_radius_metres > 0 and p_radius_metres <= 500)
    or p_limit is null or p_limit not between 1 and 100
    or not isfinite(from_at) or not isfinite(through_at)
    or from_at > through_at or through_at - from_at > interval '366 days' then
    raise exception 'Invalid duplicate candidate criteria' using errcode = '22023';
  end if;

  return query
    select c.id, c.category_id, c.status, extensions.st_distance(c.location, origin, true) as metres, c.reported_at
    from public.complaints c
    where c.location is not null and c.category_id = p_category_id
      and c.status in ('submitted','pending','in_progress','reopened')
      and c.reported_at between from_at and through_at
      and c.id is distinct from p_exclude_complaint_id
      and extensions.st_dwithin(c.location, origin, p_radius_metres, true)
    order by metres, c.reported_at desc, c.id
    limit p_limit;
end;
$$;

create function public.identify_jurisdiction(
  p_latitude double precision, p_longitude double precision, p_jurisdiction_type text default null
) returns table (
  jurisdiction_id uuid, name text, jurisdiction_type text, parent_jurisdiction_id uuid,
  boundary_verification_status text, hierarchy_depth integer
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  origin extensions.geometry := public.civic_geo_point(p_latitude, p_longitude)::extensions.geometry;
begin
  if origin is null or (p_jurisdiction_type is not null and (
    char_length(p_jurisdiction_type) > 100 or btrim(p_jurisdiction_type) = ''
  )) then
    raise exception 'Invalid jurisdiction query criteria' using errcode = '22023';
  end if;

  return query
    with recursive matches as (
      select j.id, j.name, j.jurisdiction_type, j.parent_jurisdiction_id, j.boundary_verification_status
      from public.jurisdictions j
      where j.is_active and j.boundary_verification_status = 'verified' and j.boundary is not null
        and (p_jurisdiction_type is null or j.jurisdiction_type = btrim(p_jurisdiction_type))
        and extensions.st_covers(j.boundary, origin)
    ), ancestry as (
      select m.id as match_id, m.parent_jurisdiction_id as next_parent, array[m.id] as visited, 0 as depth
      from matches m
      union all
      select a.match_id, p.parent_jurisdiction_id, a.visited || p.id, a.depth + 1
      from ancestry a join public.jurisdictions p on p.id = a.next_parent
      where not (p.id = any(a.visited)) and a.depth < 64
    ), depths as (
      select a.match_id, max(a.depth) as depth from ancestry a group by a.match_id
    )
    select m.id, m.name, m.jurisdiction_type, m.parent_jurisdiction_id, m.boundary_verification_status, d.depth
    from matches m join depths d on d.match_id = m.id
    order by d.depth desc, m.jurisdiction_type, m.name, m.id
    limit 100;
end;
$$;

revoke all on function public.civic_geo_point(double precision, double precision) from public, anon, authenticated;
revoke all on function public.calculate_distance_meters(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function public.find_nearby_complaints(double precision, double precision, double precision, uuid, public.complaint_status, integer, integer) from public, anon, authenticated;
revoke all on function public.find_duplicate_candidates(double precision, double precision, uuid, double precision, uuid, timestamptz, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.identify_jurisdiction(double precision, double precision, text) from public, anon, authenticated;

grant execute on function public.civic_geo_point(double precision, double precision) to service_role;
grant execute on function public.calculate_distance_meters(double precision, double precision, double precision, double precision) to service_role;
grant execute on function public.find_nearby_complaints(double precision, double precision, double precision, uuid, public.complaint_status, integer, integer) to service_role;
grant execute on function public.find_duplicate_candidates(double precision, double precision, uuid, double precision, uuid, timestamptz, timestamptz, integer) to service_role;
grant execute on function public.identify_jurisdiction(double precision, double precision, text) to service_role;

comment on column public.complaints.location is 'Generated WGS 84 geography from longitude then latitude. Keep numeric coordinates authoritative.';
comment on column public.profiles.preferred_location is 'Private generated WGS 84 geography. No public queries or spatial index.';
comment on column public.jurisdictions.boundary is 'Optional verified-source WGS 84 multipolygon; never infer official boundaries from names.';
comment on function public.find_duplicate_candidates(double precision, double precision, uuid, double precision, uuid, timestamptz, timestamptz, integer)
  is 'Trusted-only proximity candidates, not duplicate classification or routing decisions.';
