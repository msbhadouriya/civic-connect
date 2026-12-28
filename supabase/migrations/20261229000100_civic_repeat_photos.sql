-- Scope exact photo reuse to the authenticated owner. Existing uploads stay intact.
create index if not exists evidence_initial_hash_idx on civic_private.evidence_uploads(processed_hash,actor)
  where evidence_type='initial_report' and state='completed';

create function public.civic_own_photo(photo_hash text) returns uuid
language sql stable security definer set search_path='' as $$
  select u.complaint_id from civic_private.evidence_uploads u
  where u.actor=civic_private.verified_uid() and u.evidence_type='initial_report'
    and u.state='completed' and u.processed_hash=photo_hash
  order by u.created_at limit 1
$$;
revoke all on function public.civic_own_photo(text) from public,anon,service_role;
grant execute on function public.civic_own_photo(text) to authenticated;

-- Serialize concurrent tabs between complaint creation and private evidence finalization.
create table civic_private.report_photo_claims(
  actor uuid not null, fingerprint text not null, complaint_id uuid unique not null references public.complaints(id) on delete cascade,
  claimed_at timestamptz not null default clock_timestamp(), primary key(actor,fingerprint)
);
alter table civic_private.report_photo_claims enable row level security;
revoke all on civic_private.report_photo_claims from public,anon,authenticated,service_role;

create function public.civic_submit_photo_report(
  p_photo_hash text, p_idempotency_key text, p_title text, p_description text, p_category_id uuid,
  p_latitude double precision default null, p_longitude double precision default null,
  p_location_address text default null, p_landmark text default null,
  p_priority public.complaint_priority default null, p_duplicate_acknowledged boolean default false
) returns table(id uuid,complaint_number text,title text,category_id uuid,status public.complaint_status,
  created_at timestamptz,replayed boolean,potential_duplicate boolean)
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := civic_private.verified_uid();
  receipt record;
  previous uuid;
begin
  if p_photo_hash is null or p_photo_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid photo' using errcode='CC400';
  end if;
  perform 1 from public.profiles p where p.id=owner_id for no key update;
  previous := public.civic_own_photo(p_photo_hash);
  select * into strict receipt from public.civic_create_reviewed_complaint(
    p_idempotency_key,p_title,p_description,p_category_id,p_latitude,p_longitude,
    p_location_address,p_landmark,p_priority,p_duplicate_acknowledged);
  -- A raise rolls back complaint creation and its history in this same transaction.
  if previous is not null and previous<>receipt.id then
    raise exception 'Photo already reported' using errcode='CC410';
  end if;
  if exists(select 1 from civic_private.report_photo_claims r where r.complaint_id=receipt.id and r.fingerprint<>p_photo_hash) then
    raise exception 'Different photo on retry' using errcode='CC409';
  end if;
  insert into civic_private.report_photo_claims as r(actor,fingerprint,complaint_id)
    values(owner_id,p_photo_hash,receipt.id)
    on conflict(actor,fingerprint) do update set complaint_id=excluded.complaint_id,claimed_at=clock_timestamp()
    where r.complaint_id=excluded.complaint_id or r.claimed_at < clock_timestamp()-interval '30 minutes';
  if not found then raise exception 'Photo submission in progress' using errcode='CC411'; end if;
  return query select receipt.id,receipt.complaint_number,receipt.title,receipt.category_id,
    receipt.status,receipt.created_at,receipt.replayed,receipt.potential_duplicate;
end $$;
revoke all on function public.civic_submit_photo_report(text,text,text,text,uuid,double precision,double precision,text,text,public.complaint_priority,boolean) from public,anon,service_role;
grant execute on function public.civic_submit_photo_report(text,text,text,text,uuid,double precision,double precision,text,text,public.complaint_priority,boolean) to authenticated;

-- Enforce the server-computed image fingerprint even for uploads outside the wizard.
create function civic_private.guard_initial_photo() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.evidence_type <> 'initial_report' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.actor::text || new.processed_hash,0));
  if exists(select 1 from civic_private.report_photo_claims r where r.complaint_id=new.complaint_id
            and (r.actor<>new.actor or r.fingerprint<>new.processed_hash))
    or exists(select 1 from civic_private.evidence_uploads u where u.actor=new.actor and u.processed_hash=new.processed_hash
      and u.evidence_type='initial_report' and u.state='completed' and u.complaint_id<>new.complaint_id) then
    raise exception 'Photo already reported' using errcode='CC410';
  end if;
  return new;
end $$;
revoke all on function civic_private.guard_initial_photo() from public,anon,authenticated,service_role;
create trigger guard_initial_photo before insert or update of state on civic_private.evidence_uploads
  for each row when (new.state in ('pending','completed')) execute function civic_private.guard_initial_photo();

-- Exact coordinate and category matches are advisory even if photos or descriptions differ.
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
      c.status, c.priority, c.submitted_at, c.id, c.citizen_id, c.category_id, c.location, c.description, c.duplicate_of, c.latitude, c.longitude
    from public.complaints c
    join public.complaint_categories cat on cat.id = c.category_id
    where (status_filter is null or c.status = status_filter::public.complaint_status)
      and (search_query = '' or strpos(lower(c.title), lower(search_query)) > 0
        or strpos(lower(c.complaint_number), lower(search_query)) > 0)
    order by c.submitted_at desc, c.complaint_number desc
    limit 26 offset page_offset
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg((to_jsonb(c) - array['id','citizen_id','category_id','location','description','duplicate_of','latitude','longitude'])
      || jsonb_build_object('duplicate_reference', candidate.reference, 'duplicate_reason', candidate.reason, 'reporter_count', community.total)
      order by c.submitted_at desc, c.reference desc), '[]'::jsonb)
  ) into result from complaint_page c
  -- Distinct citizens across all pages; never return identities or change operational severity.
  cross join lateral (
    select count(distinct other.citizen_id) as total
    from public.complaints other
    where other.status<>'rejected' and c.status<>'rejected'
      and extensions.st_dwithin(other.location,c.location,300,true)
      and ((other.category_id=c.category_id and
        ((other.latitude=c.latitude and other.longitude=c.longitude)
          or lower(btrim(other.description))=lower(btrim(c.description))))
        or exists (
          select 1 from civic_private.evidence_uploads a
          join civic_private.evidence_uploads b on a.processed_hash=b.processed_hash
          where a.complaint_id=c.id and b.complaint_id=other.id
            and a.evidence_type='initial_report' and b.evidence_type='initial_report'
            and a.state='completed' and b.state='completed'
        ))
  ) community
  left join lateral (
    select prior.complaint_number as reference,
      case when prior.id=c.duplicate_of then 'Previously flagged'
        when photo.same_photo then 'Same photo and nearby location'
        when lower(btrim(prior.description))=lower(btrim(c.description)) then 'Same description and nearby location'
        else 'Same category and exact coordinates' end as reason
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
        (prior.category_id=c.category_id or photo.same_photo) and prior.status<>'rejected'
        and (prior.submitted_at,prior.id)<(c.submitted_at,c.id)
        and extensions.st_dwithin(prior.location,c.location,300,true)
        and (photo.same_photo or lower(btrim(prior.description))=lower(btrim(c.description))
          or (prior.latitude=c.latitude and prior.longitude=c.longitude))
      )
    )
    order by (prior.id is not distinct from c.duplicate_of) desc,
      photo.same_photo desc, (lower(btrim(prior.description))=lower(btrim(c.description))) desc,
      prior.submitted_at desc, prior.id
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
