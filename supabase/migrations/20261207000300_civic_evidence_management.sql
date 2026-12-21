-- Citizen-readable dimensions for completed records. Legacy metadata remains valid.
alter table public.complaint_media
  add column width integer check (width between 1 and 1920),
  add column height integer check (height between 1 and 1920),
  add constraint civic_media_dimensions_pair check ((width is null) = (height is null));
grant select (width,height) on public.complaint_media to authenticated;

-- Durable reservations are private and separate from visible completed media.
create table civic_private.evidence_uploads (
  id uuid primary key,
  complaint_id uuid not null references public.complaints(id) on delete restrict,
  actor uuid not null references public.profiles(id) on delete restrict,
  key_hash bytea not null,
  evidence_type public.evidence_type not null check (evidence_type in ('initial_report','additional_evidence')),
  original_hash text not null,
  processed_hash text not null,
  original_mime text not null,
  original_size integer not null check (original_size between 1 and 5242880),
  original_width integer not null check (original_width between 1 and 25000000),
  original_height integer not null check (original_height between 1 and 25000000),
  processed_size integer not null check (processed_size between 1 and 5242880),
  width integer not null check (width between 1 and 1920),
  height integer not null check (height between 1 and 1920),
  processing_version text not null default 'webp-v1',
  processed_at timestamptz not null default clock_timestamp(),
  state text not null default 'pending' check (state in ('pending','recovery','completed')),
  media_id uuid unique references public.complaint_media(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  unique (complaint_id,actor,key_hash),
  check ((state='completed') = (media_id is not null))
);
alter table civic_private.evidence_uploads enable row level security;
revoke all on civic_private.evidence_uploads from public,anon,authenticated,service_role;
create index civic_evidence_recovery_idx on civic_private.evidence_uploads(created_at,id)
  where state in ('pending','recovery');

-- These helpers only run through trusted RPCs. The service supplies the previously verified actor.
create function civic_private.evidence_actor_allowed(actor_id uuid, case_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.profiles p join auth.users u on u.id=p.id
    where p.id=actor_id and p.role='citizen' and p.account_status='active'
      and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=statement_timestamp())
    for share of p,u;
  if not found then raise exception 'Active Citizen required' using errcode='CE403'; end if;
  perform 1 from public.complaints c where c.id=case_id and c.citizen_id=actor_id
    and c.status='submitted' and c.verification_status='unverified' for no key update;
  if not found then raise exception 'Evidence cannot be attached' using errcode='CE409'; end if;
end;
$$;
revoke all on function civic_private.evidence_actor_allowed(uuid,uuid) from public,anon,authenticated,service_role;

create function civic_private.evidence_bucket(kind public.evidence_type) returns text
language sql immutable set search_path='' as $$
  select case kind when 'initial_report' then 'complaint-evidence' when 'additional_evidence' then 'additional-evidence' end
$$;
revoke all on function civic_private.evidence_bucket(public.evidence_type) from public,anon,authenticated,service_role;

create function public.civic_reserve_evidence(
  actor_id uuid, case_id uuid, request_key text, kind public.evidence_type, source_hash text,
  derivative_hash text, source_mime text, source_size integer, source_width integer,
  source_height integer, derivative_size integer, out_width integer, out_height integer
) returns table(operation_id uuid, operation_state text, media uuid, bucket text, object_path text)
language plpgsql security definer set search_path='' as $$
declare existing civic_private.evidence_uploads%rowtype; digest bytea; used integer;
begin
  if actor_id is null or case_id is null or request_key is null or request_key !~ '^[A-Za-z0-9._~-]{16,128}$'
    or kind is null or kind not in ('initial_report','additional_evidence')
    or source_hash is null or source_hash !~ '^[0-9a-f]{64}$'
    or derivative_hash is null or derivative_hash !~ '^[0-9a-f]{64}$'
    or source_mime is null or source_mime not in ('image/jpeg','image/png','image/webp')
    or source_size is null or source_size not between 1 and 5242880
    or source_width is null or source_width not between 1 and 25000000
    or source_height is null or source_height not between 1 and 25000000
    or source_width::bigint * source_height > 25000000
    or derivative_size is null or derivative_size not between 1 and 5242880
    or out_width is null or out_width not between 1 and 1920
    or out_height is null or out_height not between 1 and 1920 then
    raise exception 'Invalid evidence input' using errcode='CE400';
  end if;
  perform civic_private.evidence_actor_allowed(actor_id,case_id);
  digest:=sha256(convert_to(request_key,'UTF8'));
  select o.* into existing from civic_private.evidence_uploads o
    where o.complaint_id=case_id and o.actor=actor_id and o.key_hash=digest;
  if found then
    if existing.original_hash<>source_hash or existing.evidence_type<>kind then
      raise exception 'Evidence key conflict' using errcode='CE410';
    end if;
    return query select existing.id,existing.state,existing.media_id,null::text,null::text;
    return;
  end if;

  select (select count(*) from civic_private.evidence_uploads o where o.complaint_id=case_id
          and o.evidence_type=kind and o.state<>'completed')
    + (select count(*) from public.complaint_media m where m.complaint_id=case_id and m.evidence_type=kind)
    into used;
  if used >= (case when kind='initial_report' then 1 else 5 end) then
    raise exception 'Evidence quota exceeded' using errcode='CE411';
  end if;
  insert into civic_private.evidence_uploads(id,complaint_id,actor,key_hash,evidence_type,original_hash,
    processed_hash,original_mime,original_size,original_width,original_height,processed_size,width,height)
  values(gen_random_uuid(),case_id,actor_id,digest,kind,source_hash,derivative_hash,source_mime,source_size,
    source_width,source_height,derivative_size,out_width,out_height)
  returning * into existing;
  return query select existing.id,'reserved'::text,null::uuid,civic_private.evidence_bucket(kind),
    actor_id::text||'/'||case_id::text||'/'||existing.id::text||'.webp';
end;
$$;

create function public.civic_finalize_evidence(actor_id uuid, case_id uuid, operation uuid, confirmed_hash text)
returns uuid language plpgsql security definer set search_path='' as $$
declare o civic_private.evidence_uploads%rowtype; expected_path text; created_media uuid;
begin
  perform civic_private.evidence_actor_allowed(actor_id,case_id);
  select e.* into o from civic_private.evidence_uploads e
    where e.id=operation and e.actor=actor_id and e.complaint_id=case_id for update;
  if not found or o.processed_hash is distinct from confirmed_hash then
    raise exception 'Evidence finalization rejected' using errcode='CE409';
  end if;
  if o.state='completed' then return o.media_id; end if;
  expected_path:=o.actor::text||'/'||o.complaint_id::text||'/'||o.id::text||'.webp';
  if not exists (select 1 from storage.objects s
    where s.bucket_id=civic_private.evidence_bucket(o.evidence_type) and s.name=expected_path
      and s.metadata->>'size'=o.processed_size::text and s.metadata->>'mimetype'='image/webp') then
    raise exception 'Object confirmation is unavailable' using errcode='CE412';
  end if;
  insert into public.complaint_media(complaint_id,uploaded_by,storage_path,media_type,
    evidence_type,mime_type,file_size,width,height)
    values(case_id,actor_id,expected_path,'image',o.evidence_type,'image/webp',o.processed_size,o.width,o.height)
    returning id into created_media;
  update civic_private.evidence_uploads set state='completed',media_id=created_media where id=o.id;
  return created_media;
end;
$$;

create function public.civic_flag_evidence_recovery(actor_id uuid,case_id uuid,operation uuid)
returns void language sql security definer set search_path='' as $$
  update civic_private.evidence_uploads set state='recovery'
    where id=operation and actor=actor_id and complaint_id=case_id and state='pending'
$$;

-- Trusted, bounded inspection only. No deletion or takeover is implemented.
create function public.civic_inspect_evidence_recovery(max_rows integer default 25)
returns table(operation_id uuid, operation_state text, object_present boolean, referenced boolean)
language sql stable security definer set search_path='' as $$
  select o.id,o.state,exists(select 1 from storage.objects s
      where s.bucket_id=civic_private.evidence_bucket(o.evidence_type)
      and s.name=o.actor::text||'/'||o.complaint_id::text||'/'||o.id::text||'.webp'),
    exists(select 1 from public.complaint_media m where m.complaint_id=o.complaint_id
      and m.storage_path=o.actor::text||'/'||o.complaint_id::text||'/'||o.id::text||'.webp')
  from civic_private.evidence_uploads o
  where o.state in ('pending','recovery') and o.created_at<statement_timestamp()-interval '1 hour'
  order by o.created_at,o.id limit least(greatest(coalesce(max_rows,25),1),100)
$$;

create function public.civic_resolve_evidence_download(actor_id uuid,case_id uuid,media uuid)
returns table(bucket text,object_path text,mime_type text,file_size bigint,processed_hash text)
language sql stable security definer set search_path='' as $$
  select civic_private.evidence_bucket(m.evidence_type),m.storage_path,m.mime_type,m.file_size,o.processed_hash
  from public.complaint_media m
  join public.complaints c on c.id=m.complaint_id and c.citizen_id=actor_id
  join public.profiles p on p.id=c.citizen_id and p.role='citizen'
  join auth.users u on u.id=p.id and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<=statement_timestamp())
  join civic_private.evidence_uploads o on o.media_id=m.id and o.state='completed'
  where m.id=media and m.complaint_id=case_id and m.uploaded_by=actor_id
    and m.evidence_type in ('initial_report','additional_evidence')
    and m.media_type='image' and m.mime_type='image/webp' and m.file_size between 1 and 5242880
    and m.storage_path=actor_id::text||'/'||case_id::text||'/'||o.id::text||'.webp'
$$;
revoke all on function public.civic_resolve_evidence_download(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.civic_resolve_evidence_download(uuid,uuid,uuid) to service_role;

revoke all on function public.civic_reserve_evidence(uuid,uuid,text,public.evidence_type,text,text,text,integer,integer,integer,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.civic_reserve_evidence(uuid,uuid,text,public.evidence_type,text,text,text,integer,integer,integer,integer,integer,integer) to service_role;
revoke all on function public.civic_finalize_evidence(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.civic_finalize_evidence(uuid,uuid,uuid,text) to service_role;
revoke all on function public.civic_flag_evidence_recovery(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.civic_flag_evidence_recovery(uuid,uuid,uuid) to service_role;
revoke all on function public.civic_inspect_evidence_recovery(integer) from public,anon,authenticated,service_role;
grant execute on function public.civic_inspect_evidence_recovery(integer) to service_role;
