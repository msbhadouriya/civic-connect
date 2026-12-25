-- Keep the existing request fingerprint and retry contract. Duplicate review is admin-only.
create or replace function public.civic_create_reviewed_complaint(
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
      'submitted'::public.complaint_status, existing.created_at, true, false;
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

  -- Existing defaults establish the private initial state. The existing AFTER INSERT trigger writes history.
  insert into public.complaints as c
    (citizen_id, category_id, title, description, latitude, longitude, location_address, landmark,
     creation_key_hash, creation_payload_hash, creation_key_at, priority)
  values (actor,p_category_id,clean_title,clean_description,p_latitude,p_longitude,clean_address,clean_landmark,
    key_hash,payload_hash,request_time,coalesce(p_priority,'medium'))
  returning c.* into existing;

  return query select existing.id, existing.complaint_number, existing.title, existing.category_id,
    existing.status, existing.created_at, false, false;
end;
$$;


revoke execute on function public.civic_report_duplicate_candidates(uuid,double precision,double precision,text) from authenticated;

create or replace function public.civic_admin_complaint_preview(
  overview boolean, page_offset integer, search_query text, status_filter text
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not civic_private.is_active_admin() then
    raise exception 'Active admin required' using errcode = '42501';
  end if;
  if overview is null or page_offset is null or page_offset < 0
    or search_query is null or length(search_query) > 120 then
    raise exception 'Invalid complaint query' using errcode = '22023';
  end if;

  with complaint_page as (
    select c.complaint_number as reference, c.title, cat.name as category,
      c.status, c.priority, c.submitted_at, c.id, c.category_id, c.location, c.description, c.duplicate_of
    from public.complaints c
    join public.complaint_categories cat on cat.id = c.category_id
    where (status_filter is null or c.status = status_filter::public.complaint_status)
      and (search_query = '' or strpos(lower(c.title), lower(search_query)) > 0
        or strpos(lower(c.complaint_number), lower(search_query)) > 0)
    order by c.submitted_at desc, c.complaint_number desc
    limit 26 offset page_offset
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg((to_jsonb(c) - array['id','category_id','location','description','duplicate_of'])
      || jsonb_build_object('duplicate_reference', candidate.reference, 'duplicate_reason', candidate.reason)
      order by c.submitted_at desc, c.reference desc), '[]'::jsonb)
  ) into result from complaint_page c
  left join lateral (
    select prior.complaint_number as reference,
      case when prior.id=c.duplicate_of then 'Previously flagged'
        when photo.same_photo then 'Same photo and nearby location'
        else 'Same description and nearby location' end as reason
    from public.complaints prior
    cross join lateral (
      select exists (
        select 1 from civic_private.evidence_uploads current_photo
        join civic_private.evidence_uploads prior_photo on prior_photo.processed_hash=current_photo.processed_hash
        where current_photo.complaint_id=c.id and prior_photo.complaint_id=prior.id
          and current_photo.evidence_type='initial_report' and prior_photo.evidence_type='initial_report'
          and current_photo.state='completed' and prior_photo.state='completed'
      ) as same_photo
    ) photo
    where prior.id<>c.id and (
      prior.id=c.duplicate_of or (
        prior.category_id=c.category_id and prior.status<>'rejected'
        and (prior.submitted_at,prior.id)<(c.submitted_at,c.id)
        and extensions.st_dwithin(prior.location,c.location,300,true)
        and (photo.same_photo or lower(btrim(prior.description))=lower(btrim(c.description)))
      )
    )
    order by (prior.id is not distinct from c.duplicate_of) desc,
      photo.same_photo desc, prior.submitted_at desc, prior.id
    limit 1
  ) candidate on true;

  if overview then
    result := result || jsonb_build_object(
      'statuses', (select coalesce(jsonb_object_agg(status, total), '{}'::jsonb)
        from (select status, count(*) as total from public.complaints group by status) totals),
      'categories', (select coalesce(jsonb_agg(to_jsonb(totals) order by total desc, category), '[]'::jsonb)
        from (select cat.name as category, count(*) as total from public.complaints c
          join public.complaint_categories cat on cat.id = c.category_id group by cat.name) totals)
    );
  end if;
  return result;
end;
$$;

