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
      c.status, c.priority, c.submitted_at, c.id, c.category_id, c.location, c.description, c.duplicate_of, c.latitude, c.longitude
    from public.complaints c
    join public.complaint_categories cat on cat.id = c.category_id
    where (status_filter is null or c.status = status_filter::public.complaint_status)
      and (search_query = '' or strpos(lower(c.title), lower(search_query)) > 0
        or strpos(lower(c.complaint_number), lower(search_query)) > 0)
    order by c.submitted_at desc, c.complaint_number desc
    limit 26 offset page_offset
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg((to_jsonb(c) - array['id','category_id','location','description','duplicate_of','latitude','longitude'])
      || jsonb_build_object('duplicate_reference', candidate.reference, 'duplicate_reason', candidate.reason)
      order by c.submitted_at desc, c.reference desc), '[]'::jsonb)
  ) into result from complaint_page c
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
        prior.category_id=c.category_id and prior.status<>'rejected'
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

