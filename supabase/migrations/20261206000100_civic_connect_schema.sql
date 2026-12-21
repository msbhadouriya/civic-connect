-- Foundation
create type public.civic_role as enum ('citizen', 'admin');
create type public.civic_account_status as enum ('active', 'suspended', 'disabled');
create type public.complaint_status as enum ('submitted', 'pending', 'in_progress', 'resolved', 'reopened', 'rejected');
create type public.complaint_priority as enum ('low', 'medium', 'high', 'critical');
create type public.evidence_type as enum ('initial_report', 'additional_evidence', 'resolution_evidence');
create type public.complaint_verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type public.complaint_routing_status as enum ('unassigned', 'pending', 'assigned', 'failed');
create type public.ai_analysis_status as enum ('pending', 'processing', 'completed', 'failed');
create sequence public.civic_complaint_number_seq as bigint;

-- Reference data. Boundaries may be added with PostGIS in a future migration.
create table public.complaint_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  icon text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.jurisdictions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  jurisdiction_type text not null check (btrim(jurisdiction_type) <> ''),
  state text,
  district text,
  city text,
  ward_number text,
  parent_jurisdiction_id uuid references public.jurisdictions (id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_jurisdiction_id <> id)
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  department_code text not null check (btrim(department_code) <> ''),
  description text,
  jurisdiction_id uuid not null references public.jurisdictions (id) on delete restrict,
  official_email text,
  official_phone text,
  official_website text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (jurisdiction_id, department_code),
  unique (id, jurisdiction_id)
);

-- Citizen identity and complaints
create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text,
  email text,
  phone text,
  avatar_path text,
  address text,
  city text,
  state text,
  postal_code text,
  preferred_latitude double precision check (preferred_latitude between -90 and 90),
  preferred_longitude double precision check (preferred_longitude between -180 and 180),
  role public.civic_role not null default 'citizen',
  account_status public.civic_account_status not null default 'active',
  notification_preferences jsonb not null default '{"complaint_updates":true}'::jsonb
    check (jsonb_typeof(notification_preferences) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((preferred_latitude is null) = (preferred_longitude is null))
);

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  complaint_number text not null unique default (
    'CC-' || nextval('public.civic_complaint_number_seq'::regclass)::text
  ),
  citizen_id uuid not null references public.profiles (id) on delete restrict,
  category_id uuid not null references public.complaint_categories (id) on delete restrict,
  department_id uuid,
  jurisdiction_id uuid references public.jurisdictions (id) on delete restrict,
  title text not null check (btrim(title) <> ''),
  description text not null check (btrim(description) <> ''),
  status public.complaint_status not null default 'submitted',
  priority public.complaint_priority not null default 'medium',
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  location_address text,
  landmark text,
  verification_status public.complaint_verification_status not null default 'unverified',
  routing_status public.complaint_routing_status not null default 'unassigned',
  duplicate_of uuid references public.complaints (id) on delete restrict,
  is_public boolean not null default false,
  reported_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, citizen_id),
  foreign key (department_id, jurisdiction_id)
    references public.departments (id, jurisdiction_id) on delete restrict,
  check (department_id is null or jurisdiction_id is not null),
  check ((latitude is null) = (longitude is null)),
  check (duplicate_of <> id),
  check (reported_at <= submitted_at),
  check (resolved_at >= submitted_at),
  check ((status = 'resolved') = (resolved_at is not null))
);

-- Evidence, timeline, notifications, feedback, support and analysis
create table public.complaint_media (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints (id) on delete restrict,
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  storage_path text not null check (btrim(storage_path) <> ''),
  media_type text not null check (media_type in ('image', 'video', 'audio', 'document')),
  evidence_type public.evidence_type not null,
  mime_type text not null check (btrim(mime_type) <> ''),
  file_size bigint not null check (file_size >= 0),
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  check (captured_at <= created_at)
);

create table public.complaint_status_history (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints (id) on delete restrict,
  previous_status public.complaint_status,
  new_status public.complaint_status not null,
  remarks text,
  changed_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  check (previous_status is distinct from new_status)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  complaint_id uuid references public.complaints (id) on delete restrict,
  notification_type text not null check (btrim(notification_type) <> ''),
  title text not null check (btrim(title) <> ''),
  message text not null check (btrim(message) <> ''),
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (is_read = (read_at is not null)),
  check (read_at >= created_at)
);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null,
  citizen_id uuid not null references public.profiles (id) on delete restrict,
  rating smallint check (rating between 1 and 5),
  comments text,
  resolution_confirmed boolean not null default false,
  reopen_requested boolean not null default false,
  reopen_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (complaint_id, citizen_id)
    references public.complaints (id, citizen_id) on delete restrict,
  check (not (resolution_confirmed and reopen_requested)),
  check (not reopen_requested or coalesce(btrim(reopen_reason), '') <> '')
);

create table public.complaint_supports (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints (id) on delete restrict,
  citizen_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (complaint_id, citizen_id)
);

create table public.ai_analysis_logs (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints (id) on delete restrict,
  analysis_type text not null check (btrim(analysis_type) <> ''),
  model_name text,
  detected_category uuid references public.complaint_categories (id) on delete restrict,
  confidence_score numeric check (confidence_score between 0 and 1),
  suggested_priority public.complaint_priority,
  verification_result text,
  analysis_status public.ai_analysis_status not null default 'pending',
  processing_time_ms bigint check (processing_time_ms >= 0),
  response_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(response_metadata) = 'object'),
  error_message text,
  created_at timestamptz not null default now()
);

-- Trigger functions
create function public.civic_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

create function public.civic_validate_complaint_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'submitted' then
      raise exception 'New complaints must start as submitted' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.citizen_id is distinct from old.citizen_id
     or new.complaint_number is distinct from old.complaint_number then
    raise exception 'Complaint owner and number are immutable' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'submitted' and new.status in ('pending', 'in_progress', 'rejected')) or
      (old.status = 'pending' and new.status in ('in_progress', 'rejected')) or
      (old.status = 'in_progress' and new.status in ('resolved', 'rejected')) or
      (old.status = 'resolved' and new.status = 'reopened') or
      (old.status = 'reopened' and new.status in ('pending', 'in_progress', 'rejected'))
    ) then
      raise exception 'Invalid complaint status transition from % to %', old.status, new.status using errcode = '23514';
    end if;
    new.resolved_at := case when new.status = 'resolved' then statement_timestamp() else null end;
  elsif new.resolved_at is distinct from old.resolved_at then
    raise exception 'Resolution timestamp is managed by complaint status' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function public.civic_record_complaint_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare prior_status public.complaint_status;
begin
  if tg_op = 'UPDATE' then
    if new.status = old.status then return new; end if;
    prior_status := old.status;
  end if;
  insert into public.complaint_status_history (complaint_id, previous_status, new_status, changed_by)
    values (new.id, prior_status, new.status, (select p.id from public.profiles p where p.id = auth.uid()));
  return new;
end;
$$;

create function public.civic_preserve_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Complaint history is append-only' using errcode = '55000';
end;
$$;

create function public.civic_create_citizen_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, phone)
    values (new.id, new.email, new.phone);
  return new;
end;
$$;

create trigger civic_profile_after_auth_insert
  after insert on auth.users for each row execute function public.civic_create_citizen_profile();
create trigger civic_complaints_validate
  before insert or update on public.complaints for each row execute function public.civic_validate_complaint_status();
create trigger civic_complaints_history
  after insert or update of status on public.complaints for each row execute function public.civic_record_complaint_status();
create trigger civic_history_append_only
  before update or delete or truncate on public.complaint_status_history
  for each statement execute function public.civic_preserve_history();

-- Selective indexes. Unique constraints already index their columns.
create index civic_complaints_citizen_date_idx on public.complaints (citizen_id, reported_at desc);
create index civic_complaints_status_date_idx on public.complaints (status, reported_at desc);
create index civic_complaints_category_idx on public.complaints (category_id);
create index civic_complaints_department_jurisdiction_idx on public.complaints (department_id, jurisdiction_id);
create index civic_complaints_jurisdiction_idx on public.complaints (jurisdiction_id);
create index civic_complaints_reported_idx on public.complaints (reported_at desc);
create index civic_complaints_duplicate_idx on public.complaints (duplicate_of) where duplicate_of is not null;
create index civic_jurisdictions_parent_idx on public.jurisdictions (parent_jurisdiction_id) where parent_jurisdiction_id is not null;
create index civic_media_complaint_idx on public.complaint_media (complaint_id);
create index civic_history_complaint_date_idx on public.complaint_status_history (complaint_id, created_at);
create index civic_notifications_user_read_date_idx on public.notifications (user_id, is_read, created_at desc);
create index civic_notifications_complaint_idx on public.notifications (complaint_id);
create index civic_feedback_complaint_idx on public.feedback (complaint_id, citizen_id);
create index civic_supports_citizen_idx on public.complaint_supports (citizen_id);
create index civic_analysis_complaint_idx on public.ai_analysis_logs (complaint_id);

-- Deny by default. No access policies are introduced in this step.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'complaint_categories', 'jurisdictions', 'departments', 'complaints',
    'complaint_media', 'complaint_status_history', 'notifications', 'feedback',
    'complaint_supports', 'ai_analysis_logs'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
  end loop;

  foreach table_name in array array[
    'profiles', 'complaint_categories', 'jurisdictions', 'departments', 'complaints', 'feedback'
  ] loop
    execute format('create trigger civic_touch_updated_at before update on public.%I for each row execute function public.civic_touch_updated_at()', table_name);
  end loop;
end;
$$;

revoke all on sequence public.civic_complaint_number_seq from public, anon, authenticated;
revoke insert, update, delete, truncate on public.complaint_status_history from service_role;
revoke all on function public.civic_touch_updated_at() from public, anon, authenticated, service_role;
revoke all on function public.civic_validate_complaint_status() from public, anon, authenticated, service_role;
revoke all on function public.civic_record_complaint_status() from public, anon, authenticated, service_role;
revoke all on function public.civic_preserve_history() from public, anon, authenticated, service_role;
revoke all on function public.civic_create_citizen_profile() from public, anon, authenticated, service_role;
