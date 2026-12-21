-- Bucket configuration only. Object bytes and metadata are managed by the Storage API.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 2097152, array['image/jpeg','image/png','image/webp']),
  ('complaint-evidence', 'complaint-evidence', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('additional-evidence', 'additional-evidence', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('resolution-evidence', 'resolution-evidence', false, 5242880, array['image/jpeg','image/png','image/webp']);

create function public.civic_avatar_path_matches(citizen uuid, object_path text) returns boolean
language sql immutable strict set search_path = '' as $$
  select object_path ~ ('^' || citizen::text || '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$');
$$;
revoke all on function public.civic_avatar_path_matches(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.civic_avatar_path_matches(uuid,text) to authenticated, service_role;

alter table public.profiles add constraint civic_avatar_path_owner
  check (avatar_path is null or public.civic_avatar_path_matches(id, avatar_path));

-- Reference updates and Storage deletions serialize on the same profile row.
-- The API's DELETE can only remove an unreferenced object; UPDATE is never granted by policy.
create function public.civic_avatar_may_delete(object_path text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  citizen uuid := auth.uid();
  current_path text;
begin
  if public.civic_avatar_path_matches(citizen, object_path) is distinct from true then
    return false;
  end if;
  select avatar_path into current_path from public.profiles
    where id = citizen and account_status = 'active' for update;
  return found and current_path is distinct from object_path;
end;
$$;
revoke all on function public.civic_avatar_may_delete(text) from public, anon, authenticated, service_role;
grant execute on function public.civic_avatar_may_delete(text) to authenticated;

create function public.civic_set_avatar(expected_path text default null, new_path text default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  citizen uuid := auth.uid();
  current_path text;
begin
  if citizen is null then return false; end if;
  select avatar_path into current_path from public.profiles
    where id = citizen and account_status = 'active' for update;
  if not found or current_path is distinct from expected_path then return false; end if;
  if new_path is not null then
    if public.civic_avatar_path_matches(citizen, new_path) is distinct from true then return false; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'avatars'
        and o.name = new_path and o.owner_id = citizen::text) then return false; end if;
  end if;
  update public.profiles set avatar_path = new_path where id = citizen;
  return true;
end;
$$;
revoke all on function public.civic_set_avatar(text,text) from public, anon, authenticated, service_role;
grant execute on function public.civic_set_avatar(text,text) to authenticated;

create policy "Citizens can upload owned avatars" on storage.objects
for insert to authenticated with check (
  bucket_id = 'avatars'
  and owner_id = (select auth.uid()::text)
  and public.civic_avatar_path_matches((select auth.uid()), name)
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active')
);

create policy "Citizens can read owned avatars" on storage.objects
for select to authenticated using (
  bucket_id = 'avatars'
  and owner_id = (select auth.uid()::text)
  and public.civic_avatar_path_matches((select auth.uid()), name)
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active')
);

create policy "Citizens can delete owned unreferenced avatars" on storage.objects
for delete to authenticated using (
  bucket_id = 'avatars'
  and owner_id = (select auth.uid()::text)
  and public.civic_avatar_may_delete(name)
);

-- Evidence buckets intentionally have no browser policies in Step 02.4.

