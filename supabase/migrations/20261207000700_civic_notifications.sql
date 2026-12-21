alter table public.notifications add column event_key text unique;

create function civic_private.notify_complaint_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  kind text;
  heading text;
  detail text;
begin
  if tg_table_schema='civic_private' then
    if new.state <> 'ASSIGNED' then return new; end if;
    kind := 'department_assigned';
    heading := 'Department assigned';
    detail := 'Civic Connect assigned your report to a department internally.';
  elsif new.previous_status is null and new.new_status='submitted' then
    kind := 'complaint_submitted';
    heading := 'Report submitted';
    detail := 'Civic Connect received your report.';
  elsif new.previous_status is not null then
    kind := case new.new_status when 'resolved' then 'complaint_resolved'
      when 'reopened' then 'complaint_reopened' else 'complaint_status_updated' end;
    heading := case new.new_status when 'resolved' then 'Report resolved'
      when 'reopened' then 'Report reopened' else 'Report status updated' end;
    detail := 'Your report status is now ' || replace(new.new_status::text,'_',' ') || '.';
  else
    return new;
  end if;
  insert into public.notifications(user_id,complaint_id,notification_type,title,message,event_key)
    select c.citizen_id,c.id,kind,heading,detail,tg_table_name || ':' || new.id::text
    from public.complaints c where c.id=new.complaint_id
    on conflict (event_key) do nothing;
  return new;
end;
$$;

revoke all on function civic_private.notify_complaint_event() from public, anon, authenticated, service_role;
create trigger civic_history_notification after insert on public.complaint_status_history
  for each row execute function civic_private.notify_complaint_event();
create trigger civic_assignment_notification after insert on civic_private.routing_events
  for each row execute function civic_private.notify_complaint_event();
