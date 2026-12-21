-- Authorized Postgres test only. All fixture changes are rolled back.
do $$
declare
  citizen uuid := gen_random_uuid();
  other_citizen uuid := gen_random_uuid();
begin
  begin
    insert into auth.users (id, email_confirmed_at, raw_user_meta_data) values
      (citizen, now(), '{"full_name":"Citizen fixture","phone":"1234567890","role":"admin","account_status":"disabled"}'),
      (other_citizen, now(), '{"name":"Second citizen"}');
    if not exists (select 1 from public.profiles where id=citizen and role='citizen' and account_status='active'
      and full_name='Citizen fixture' and phone='1234567890') then
      raise exception 'Profile bootstrap failed or accepted untrusted privileges';
    end if;

    perform set_config('request.jwt.claim.sub', citizen::text, true);
    set local role authenticated;
    if (select count(*) from public.profiles where id in (citizen, other_citizen)) <> 1 then
      raise exception 'Own-profile policy did not isolate records';
    end if;
    update public.profiles set full_name='Edited fixture', preferred_latitude=23, preferred_longitude=77 where id=citizen;
    if not found then raise exception 'Allowed profile update was denied'; end if;
    update public.profiles set full_name='Unauthorized edit' where id=other_citizen;
    if found then raise exception 'Cross-user profile update succeeded'; end if;

    begin
      update public.profiles set role='admin' where id=citizen;
      raise exception 'Role update succeeded';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.profiles set account_status='disabled' where id=citizen;
      raise exception 'Account status update succeeded';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.profiles set id=other_citizen where id=citizen;
      raise exception 'Ownership update succeeded';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.profiles set email='other@example.invalid' where id=citizen;
      raise exception 'Direct profile email update succeeded';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.profiles (id) values (gen_random_uuid());
      raise exception 'Direct profile creation succeeded';
    exception when insufficient_privilege then null;
    end;
    begin
      perform citizen_id from public.complaints;
      raise exception 'Protected complaint ownership column became visible';
    exception when insufficient_privilege then null;
    end;
    reset role;
    set local role anon;
    begin
      perform id from public.profiles;
      raise exception 'Anonymous profile access succeeded';
    exception when insufficient_privilege then null;
    end;
    reset role;
    raise sqlstate 'CC023' using message='Rollback successful authentication tests';
  exception when sqlstate 'CC023' then null;
  end;
  if exists(select 1 from auth.users where id in(citizen, other_citizen))
    or exists(select 1 from public.profiles where id in(citizen, other_citizen)) then
    raise exception 'Unexpected persistent test records';
  end if;
end;
$$;
