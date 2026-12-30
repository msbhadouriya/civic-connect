-- Allow QA without a second image. Retain evidence checks when one is attached.
create or replace function civic_private.guard_work_status() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status=old.status then return new; end if;
  if new.status='reopened' then
    delete from civic_private.field_work where complaint_id=new.id;
  elsif new.status='in_progress' and not exists(
    select from civic_private.field_work where complaint_id=new.id
  ) then raise exception 'Assign a field supervisor first' using errcode='23514';
  elsif new.status='resolved' and (old.status<>'in_progress' or not exists(
    select from civic_private.field_work w
      left join storage.objects o on o.bucket_id='resolution-evidence' and o.name=w.after_path
      join public.complaint_media m on m.id=w.before_media and m.complaint_id=w.complaint_id
    where (w.after_path is null or o.name is not null)
      and w.complaint_id=new.id and w.checked_at is not null and w.checked_by is not null
  )) then raise exception 'QA approval required' using errcode='23514';
  end if;
  return new;
end $$;

create or replace function public.civic_admin_field_review(reference text, operation text default 'read',
  expected timestamptz default null, detail text default null, notes text default null,
  supervisor_name text default null, photo_path text default null, before_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  s jsonb;
  cid uuid;
  work civic_private.field_work%rowtype;
begin
  s:=public.civic_admin_case_review(reference);
  cid:=(s->>'id')::uuid;
  select * into work from civic_private.field_work where complaint_id=cid;
  if operation<>'read' then
    if expected is distinct from (s->>'version')::timestamptz then raise serialization_failure; end if;
    if operation in ('verify','reject','duplicate','resolve') then
      s:=public.civic_admin_case_review(reference,operation,expected,detail,notes);
    elsif operation='dispatch' and s->>'status'='pending' and s->>'verification'='verified' then
      insert into civic_private.field_work(complaint_id,supervisor) values(cid,btrim(supervisor_name));
      s:=public.civic_admin_case_review(reference,'dispatch',expected,detail,notes);
    elsif s->>'status'='in_progress' then
      if operation='supervisor' and work.complaint_id is null then
        insert into civic_private.field_work(complaint_id,supervisor) values(cid,btrim(supervisor_name));
      elsif operation='photo' and work.checked_at is null and exists(
        select from storage.objects o where o.bucket_id='resolution-evidence' and o.name=photo_path
          and public.civic_work_photo_allowed(photo_path,true) and o.created_at>=work.started_at
          and o.metadata->>'mimetype'='image/webp' and (o.metadata->>'size')::bigint between 1 and 5242880
      ) then
        update civic_private.field_work set after_path=photo_path where complaint_id=cid;
      elsif operation='qa' and work.complaint_id is not null and work.checked_at is null
        and work.after_path is not distinct from photo_path
        and (s->'photos') ? before_id::text and (work.after_path is null or exists(
          select from storage.objects where bucket_id='resolution-evidence' and name=work.after_path
        )) then
        update civic_private.field_work set before_media=before_id,checked_by=auth.uid(),checked_at=clock_timestamp()
          where complaint_id=cid;
      else raise invalid_parameter_value; end if;
      update public.complaints set updated_at=clock_timestamp() where id=cid;
      s:=public.civic_admin_case_review(reference);
    else raise invalid_parameter_value; end if;
    select * into work from civic_private.field_work where complaint_id=cid;
    insert into civic_private.admin_reviews(complaint_id,reviewer,action,detail)
      values(cid,auth.uid(),'field_'||operation,case when operation in ('dispatch','supervisor') then work.supervisor
        when operation in ('photo','qa') then work.after_path end);
  end if;
  return s||jsonb_build_object('supervisor',work.supervisor,'after_path',work.after_path,
    'before_id',work.before_media,'checked_at',work.checked_at);
end $$;
