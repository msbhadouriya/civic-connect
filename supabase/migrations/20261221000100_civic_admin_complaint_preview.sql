-- Expose a read-only complaint projection to active admins only.
create function public.civic_admin_complaint_preview(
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
      c.status, c.priority, c.submitted_at
    from public.complaints c
    join public.complaint_categories cat on cat.id = c.category_id
    where (status_filter is null or c.status = status_filter::public.complaint_status)
      and (search_query = '' or strpos(lower(c.title), lower(search_query)) > 0
        or strpos(lower(c.complaint_number), lower(search_query)) > 0)
    order by c.submitted_at desc, c.complaint_number desc
    limit 26 offset page_offset
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg(to_jsonb(c) order by c.submitted_at desc, c.reference desc), '[]'::jsonb)
  ) into result from complaint_page c;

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

revoke all on function public.civic_admin_complaint_preview(boolean, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.civic_admin_complaint_preview(boolean, integer, text, text)
  to authenticated;
