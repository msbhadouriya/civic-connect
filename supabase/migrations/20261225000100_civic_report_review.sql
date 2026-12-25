-- Match reviewed public summaries against the draft. Exact complaint locations
-- and private complaint text are never used for cross-account discovery.
create function public.civic_report_duplicate_candidates(
  p_category_id uuid, p_latitude double precision, p_longitude double precision, p_description text
) returns table (id uuid, reference text, summary text, status public.complaint_status)
language plpgsql stable security definer set search_path = '' as $$
declare
  origin extensions.geography;
  terms text[];
begin
  if not exists (select 1 from public.profiles p where p.id=civic_private.verified_uid()
    and p.role='citizen' and p.account_status='active') then
    raise exception 'Active citizen required' using errcode='42501';
  end if;
  origin := public.civic_geo_point(p_latitude,p_longitude);
  if origin is null or p_category_id is null or p_description is null
    or char_length(btrim(p_description)) not between 1 and 4000 then
    raise exception 'Invalid draft' using errcode='CC400';
  end if;
  terms := tsvector_to_array(to_tsvector('pg_catalog.english', p_description));
  return query
    with nearby as materialized (
      select c.id, c.complaint_number, c.public_summary, c.status,
        extensions.st_distance(c.public_location,origin,true) as distance
      from public.complaints c
      where c.category_id=p_category_id and c.is_public and c.verification_status='verified'
        and c.status in ('submitted','pending','in_progress','reopened')
        and c.public_summary is not null and c.public_location is not null
        and extensions.st_dwithin(c.public_location,origin,300,true)
      order by distance,c.id limit 50
    )
    select n.id,n.complaint_number,n.public_summary,n.status from nearby n
    cross join lateral (select tsvector_to_array(to_tsvector('pg_catalog.english',n.public_summary)) as words) t
    cross join lateral (select count(*) as shared from unnest(terms) as word where word=any(t.words)) similarity
    where similarity.shared >= 2 and similarity.shared * 3 >= least(cardinality(terms),cardinality(t.words))
    order by similarity.shared desc,n.distance,n.id limit 3;
end;
$$;

revoke all on function public.civic_report_duplicate_candidates(uuid,double precision,double precision,text)
  from public, anon, authenticated, service_role;
grant execute on function public.civic_report_duplicate_candidates(uuid,double precision,double precision,text)
  to authenticated;

create function public.civic_create_reviewed_complaint(
  p_idempotency_key text,
  p_title text,
  p_description text,
  p_category_id uuid,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_location_address text default null,
  p_landmark text default null,
  p_priority public.complaint_priority default null,
  p_duplicate_acknowledged boolean default false
) returns table (
  id uuid,
  complaint_number text,
  title text,
  category_id uuid,
  status public.complaint_status,
  created_at timestamptz,
  replayed boolean,
  potential_duplicate boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := civic_private.verified_uid();
  -- Same edge whitespace as JavaScript String.trim().
  whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  clean_title text := btrim(p_title, whitespace);
  clean_description text := btrim(p_description, whitespace);
  clean_address text := btrim(p_location_address, whitespace);
  clean_landmark text := btrim(p_landmark, whitespace);
  key_hash bytea;
  payload_hash bytea;
  request_time timestamptz;
  candidate uuid;
  existing public.complaints%rowtype;
begin
  -- Per-citizen lock serializes new keys, rate checks and changes to account status.
  perform 1 from public.profiles p
    where p.id=actor and p.role='citizen' and p.account_status='active' for no key update;
  if not found then raise exception 'Active verified citizen required' using errcode='CC403'; end if;

  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._~-]{16,128}$'
    or clean_title is null or char_length(clean_title) not between 1 and 120
    or clean_description is null or char_length(clean_description) not between 1 and 4000
    or p_category_id is null
    or (p_latitude is null) <> (p_longitude is null)
    or (p_latitude is not null and not (p_latitude between -90 and 90 and p_longitude between -180 and 180))
    or (clean_address is not null and char_length(clean_address) not between 1 and 300)
    or (clean_landmark is not null and char_length(clean_landmark) not between 1 and 200) then
    raise exception 'Invalid complaint input' using errcode='CC400';
  end if;

  key_hash := sha256(convert_to(p_idempotency_key,'UTF8'));
  payload_hash := sha256(convert_to((jsonb_build_array(clean_title, clean_description, p_category_id,
    case when p_latitude=0 then 0::double precision else p_latitude end,
    case when p_longitude=0 then 0::double precision else p_longitude end,
    clean_address, clean_landmark)
    || case when p_priority is null and p_duplicate_acknowledged is not true then '[]'::jsonb
      else jsonb_build_array(p_priority, p_duplicate_acknowledged is true) end)::text,'UTF8'));
  select c.* into existing from public.complaints c
    where c.citizen_id=actor and c.creation_key_hash=key_hash;
  if found then
    if existing.creation_payload_hash is distinct from payload_hash then
      raise exception 'Idempotency key conflicts with previous submission' using errcode='CC409';
    end if;
    return query select existing.id, existing.complaint_number, clean_title, p_category_id,
      'submitted'::public.complaint_status, existing.created_at, true, existing.duplicate_of is not null;
    return;
  end if;

  -- Replays are free. New submissions are limited even when Express is bypassed.
  request_time := clock_timestamp();
  if (select count(*) from (
    select 1 from public.complaints c where c.citizen_id=actor and c.creation_key_at is not null
      and c.creation_key_at > request_time - interval '10 minutes' limit 10
  ) recent) >= 10 then
    raise exception 'Complaint creation limit reached' using errcode='CC429';
  end if;

  perform 1 from public.complaint_categories c where c.id=p_category_id and c.is_active for share;
  if not found then raise exception 'Complaint category unavailable' using errcode='CC422'; end if;

  if p_latitude is not null then
    select m.id into candidate from public.civic_report_duplicate_candidates(p_category_id,p_latitude,p_longitude,clean_description) m limit 1;
    if candidate is not null and p_duplicate_acknowledged is not true then
      raise exception 'Potential duplicate requires confirmation' using errcode='CC412';
    end if;
  end if;

  -- Existing defaults establish the private initial state. The existing AFTER INSERT trigger writes history.
  insert into public.complaints as c
    (citizen_id, category_id, title, description, latitude, longitude, location_address, landmark,
     creation_key_hash, creation_payload_hash, creation_key_at, priority, duplicate_of)
  values (actor,p_category_id,clean_title,clean_description,p_latitude,p_longitude,clean_address,clean_landmark,
    key_hash,payload_hash,request_time,coalesce(p_priority,'medium'),candidate)
  returning c.* into existing;

  return query select existing.id, existing.complaint_number, existing.title, existing.category_id,
    existing.status, existing.created_at, false, existing.duplicate_of is not null;
end;
$$;

revoke all on function public.civic_create_reviewed_complaint(text,text,text,uuid,double precision,double precision,text,text,public.complaint_priority,boolean) from public, anon, authenticated, service_role;
grant execute on function public.civic_create_reviewed_complaint(text,text,text,uuid,double precision,double precision,text,text,public.complaint_priority,boolean) to authenticated;
