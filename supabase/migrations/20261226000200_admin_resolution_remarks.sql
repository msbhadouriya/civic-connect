-- The admin review and the history notification share a transaction.
create function civic_private.require_resolution_remarks() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.detail is null or char_length(regexp_replace(new.detail,'[[:space:]]','','g')) < 5 then
    raise exception 'Resolution remarks required' using errcode='22023';
  end if;
  update public.notifications n set message=c.complaint_number || ' resolved. ' || new.detail
    from public.complaints c, public.complaint_status_history h
    where c.id=new.complaint_id and h.complaint_id=c.id and h.new_status='resolved'
      and h.created_at=now() and h.changed_by=new.reviewer
      and n.event_key='complaint_status_history:' || h.id::text;
  if not found then raise exception 'Missing resolution notification'; end if;
  return new;
end;
$$;
revoke all on function civic_private.require_resolution_remarks() from public,anon,authenticated,service_role;
create trigger require_resolution_remarks after insert on civic_private.admin_reviews
  for each row when (new.action='resolve') execute function civic_private.require_resolution_remarks();
