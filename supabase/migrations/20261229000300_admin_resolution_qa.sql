create table civic_private.field_work (
  complaint_id uuid primary key references public.complaints(id),
  supervisor text not null check(length(btrim(supervisor)) between 2 and 100),
  started_at timestamptz not null default clock_timestamp(),
  after_path text unique,
  before_media uuid references public.complaint_media(id),
  checked_by uuid references public.profiles(id),
  checked_at timestamptz
);
alter table civic_private.field_work enable row level security;
revoke all on civic_private.field_work from public,anon,authenticated,service_role;

create function public.civic_work_photo_allowed(object_path text, uploading boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select civic_private.is_active_admin() and exists (
    select from civic_private.field_work w join public.complaints c on c.id=w.complaint_id
    where case when uploading then c.status='in_progress' and w.checked_at is null
      and object_path ~ ('^'||auth.uid()::text||'/'||c.id::text||'/[a-f0-9-]{36}\.webp$')
      else w.after_path=object_path end
  )
$$;
revoke all on function public.civic_work_photo_allowed(text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.civic_work_photo_allowed(text,boolean) to authenticated;
create policy "Admin field evidence upload" on storage.objects for insert to authenticated
  with check (bucket_id='resolution-evidence' and public.civic_work_photo_allowed(name,true));
create policy "Admin field evidence read" on storage.objects for select to authenticated
  using (bucket_id='resolution-evidence' and public.civic_work_photo_allowed(name,false));

-- Enforce the same gate even for the earlier review RPCs.
create function civic_private.guard_work_status() returns trigger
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
      join storage.objects o on o.bucket_id='resolution-evidence' and o.name=w.after_path
      join public.complaint_media m on m.id=w.before_media and m.complaint_id=w.complaint_id
    where w.complaint_id=new.id and w.checked_at is not null and w.checked_by is not null
  )) then raise exception 'QA approval required' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function civic_private.guard_work_status() from public,anon,authenticated,service_role;
create trigger civic_guard_field_work before update of status on public.complaints
  for each row execute function civic_private.guard_work_status();

create function public.civic_admin_field_review(reference text, operation text default 'read',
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
      elsif operation='qa' and work.checked_at is null and work.after_path=photo_path
        and (s->'photos') ? before_id::text and exists(
          select from storage.objects where bucket_id='resolution-evidence' and name=work.after_path
        ) then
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
revoke all on function public.civic_admin_field_review(text,text,timestamptz,text,text,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.civic_admin_field_review(text,text,timestamptz,text,text,text,text,uuid) to authenticated;
