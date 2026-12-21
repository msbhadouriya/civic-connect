-- Extend the existing Auth trigger and keep profile privileges scoped to ownership.
create or replace function public.civic_create_citizen_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 120), ''),
    new.email,
    coalesce(nullif(new.phone, ''), nullif(left(btrim(new.raw_user_meta_data ->> 'phone'), 40), ''))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.civic_create_citizen_profile() from public, anon, authenticated, service_role;

insert into public.profiles (id, full_name, email, phone)
select id, nullif(left(btrim(coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name', '')),120),''),
  email, coalesce(nullif(phone,''), nullif(left(btrim(raw_user_meta_data ->> 'phone'),40),''))
from auth.users
on conflict (id) do nothing;

grant select on public.profiles to authenticated;
grant update (full_name, phone, address, city, state, postal_code, preferred_latitude, preferred_longitude, notification_preferences)
  on public.profiles to authenticated;

create policy "Read own profile" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "Update own active profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id and account_status = 'active')
  with check ((select auth.uid()) = id and account_status = 'active');
