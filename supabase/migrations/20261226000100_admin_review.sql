-- Internal assignments are separate from verified geographical routing.
create table civic_private.admin_reviews (
  id bigint generated always as identity primary key,
  complaint_id uuid not null references public.complaints(id),
  reviewer uuid not null references public.profiles(id),
  action text not null,
  detail text,
  created_at timestamptz not null default clock_timestamp()
);
alter table civic_private.admin_reviews enable row level security;
revoke all on civic_private.admin_reviews from public,anon,authenticated,service_role;
create index admin_reviews_case on civic_private.admin_reviews(complaint_id,action,id desc);

create function public.civic_review_state(case_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('verification',c.verification_status,'department',coalesce(d.name,
    (select r.detail from civic_private.admin_reviews r where r.complaint_id=c.id and r.action='assign' order by id desc limit 1)),
    'duplicate',c.duplicate_of is not null)
  from public.complaints c left join public.departments d on d.id=c.department_id
  where c.id=case_id and (civic_private.is_active_admin() or civic_private.owns_complaint(c.id))
$$;

create function public.civic_admin_review(reference text, operation text default 'read',
  expected timestamptz default null, detail text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  c public.complaints%rowtype;
  original uuid;
  note text := nullif(btrim(detail),'');
  message_text text;
begin
  if not civic_private.is_active_admin() then raise insufficient_privilege; end if;
  select * into strict c from public.complaints where complaint_number=reference for update;
  if operation is distinct from 'read' then
    if expected is distinct from c.updated_at then raise exception 'Reload complaint' using errcode='40001'; end if;
    if c.status in ('resolved','rejected') or length(note)>200 then raise invalid_parameter_value; end if;
    case
      when operation='verify' and (c.verification_status in ('unverified','pending') or c.status='reopened') then
        c.verification_status := 'verified';
        if c.status in ('submitted','reopened') then c.status:='pending'; end if;
        message_text := 'Your complaint has been verified.';
      when operation='assign' and c.verification_status='verified' and c.department_id is null
        and c.status='pending' and length(note) between 2 and 100 then
        message_text := 'Assigned internally to '||note||'.';
      when operation='start' and c.verification_status='verified' and c.status='pending'
        and (public.civic_review_state(c.id)->>'department') is not null then
        c.status := 'in_progress';
      when operation='resolve' and c.status='in_progress' and c.verification_status='verified' then
        c.status := 'resolved';
      when operation in ('reject','duplicate') and note is not null then
        if operation='duplicate' then
          select id into original from public.complaints where complaint_number=upper(note)
            and id<>c.id and duplicate_of is null and status<>'rejected'
            and submitted_at<=c.submitted_at for update;
          if original is null or exists(select 1 from public.complaints where duplicate_of=c.id) then
            raise exception 'Invalid original' using errcode='22023';
          end if;
          c.duplicate_of := original;
          message_text := 'Closed as a duplicate of an existing complaint.';
        else
          message_text := 'Rejected: '||note;
        end if;
        c.status:='rejected';
        c.verification_status:='rejected';
      else raise invalid_parameter_value;
    end case;
    update public.complaints set status=c.status, verification_status=c.verification_status,
      duplicate_of=c.duplicate_of where id=c.id returning * into c;
    insert into civic_private.admin_reviews(complaint_id,reviewer,action,detail)
      values(c.id,auth.uid(),operation,note);
    if message_text is not null then
      insert into public.notifications(user_id,complaint_id,notification_type,title,message)
        values(c.citizen_id,c.id,case when operation='assign' then 'department_assigned' else 'complaint_status_updated' end,
          'Complaint review',reference||' · '||message_text);
    end if;
  end if;
  return public.civic_review_state(c.id) || jsonb_build_object('id',c.id,'version',c.updated_at,
    'status',c.status,'title',c.title,'description',c.description,'location',c.location_address,
    'lat',c.latitude,'lng',c.longitude,'priority',c.priority,'routed',c.department_id is not null,
    'category',(select name from public.complaint_categories where id=c.category_id),
    'original',(select complaint_number from public.complaints where id=c.duplicate_of),
    'photos',coalesce((select jsonb_agg(m.id order by m.created_at) from public.complaint_media m
      where m.complaint_id=c.id and m.media_type='image' and m.evidence_type in ('initial_report','additional_evidence')),'[]'::jsonb));
end;
$$;

create function public.civic_admin_media_owner(case_id uuid, media uuid) returns uuid
language sql stable security definer set search_path='' as $$
  select c.citizen_id from public.complaints c join public.complaint_media m on m.complaint_id=c.id
  where civic_private.is_active_admin() and c.id=case_id and m.id=media and m.uploaded_by=c.citizen_id
    and m.media_type='image' and m.evidence_type in ('initial_report','additional_evidence')
$$;
revoke all on function public.civic_review_state(uuid),public.civic_admin_review(text,text,timestamptz,text),
  public.civic_admin_media_owner(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.civic_review_state(uuid),public.civic_admin_review(text,text,timestamptz,text),
  public.civic_admin_media_owner(uuid,uuid) to authenticated;
