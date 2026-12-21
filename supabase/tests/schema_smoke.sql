-- Run only against an authorized database. All fixture writes are rolled back
-- by the inner subtransaction even when every assertion passes.
do $$
declare
  citizen uuid := gen_random_uuid();
  other_citizen uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  area uuid := gen_random_uuid();
  other_area uuid := gen_random_uuid();
  department uuid := gen_random_uuid();
  complaint uuid := gen_random_uuid();
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'complaint_categories', 'jurisdictions', 'departments', 'complaints', 'complaint_media',
    'complaint_status_history', 'notifications', 'feedback', 'complaint_supports', 'ai_analysis_logs'
  ] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = table_name and c.relrowsecurity) then
      raise exception 'RLS missing on %', table_name;
    end if;
    if has_table_privilege('anon', 'public.' || table_name, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or has_any_column_privilege('anon', 'public.' || table_name, 'SELECT,INSERT,UPDATE,REFERENCES')
      or has_table_privilege('authenticated', 'public.' || table_name, 'INSERT,UPDATE,DELETE,TRUNCATE')
      or has_any_column_privilege('authenticated', 'public.' || table_name, 'INSERT,REFERENCES')
      or (table_name <> 'profiles' and has_any_column_privilege('authenticated', 'public.' || table_name, 'UPDATE')) then
      raise exception 'Unexpected browser role privileges on %', table_name;
    end if;
  end loop;

  begin
    insert into auth.users (id, raw_user_meta_data) values
      (citizen, '{"role":"admin"}'::jsonb), (other_citizen, '{}'::jsonb);
    if not exists (select 1 from public.profiles where id = citizen and role = 'citizen') then
      raise exception 'Signup hook failed to create citizen without elevating privileges';
    end if;
    insert into public.complaint_categories (id, name, slug) values (category, 'Rollback fixture', 'test-' || category);
    insert into public.jurisdictions (id, name, jurisdiction_type) values
      (area, 'Rollback fixture', 'test'), (other_area, 'Rollback fixture 2', 'test');
    insert into public.departments (id, name, department_code, jurisdiction_id)
      values (department, 'Rollback fixture', 'TEST', area);
    -- Explicit number prevents consuming a production sequence value during the test.
    insert into public.complaints (id, complaint_number, citizen_id, category_id, title, description, department_id, jurisdiction_id)
      values (complaint, 'TEST-' || complaint, citizen, category, 'Test', 'Rollback fixture', department, area);

    begin
      insert into public.complaint_categories (id, name, slug) values (category, 'Duplicate ID', 'other-' || category);
      raise exception 'Duplicate primary key accepted';
    exception when unique_violation then null;
    end;
    begin
      insert into public.complaint_categories (name, slug) values ('Duplicate slug', 'test-' || category);
      raise exception 'Duplicate category slug accepted';
    exception when unique_violation then null;
    end;
    begin
      insert into public.complaints (id, complaint_number, citizen_id, category_id, title, description)
        values (gen_random_uuid(), 'TEST-FK-' || complaint, citizen, gen_random_uuid(), 'Test', 'Rollback fixture');
      raise exception 'Missing category accepted';
    exception when foreign_key_violation then null;
    end;
    begin
      insert into public.complaint_media (complaint_id, uploaded_by, storage_path, media_type, evidence_type, mime_type, file_size)
        values (gen_random_uuid(), citizen, 'fixture/missing-case', 'image', 'initial_report', 'image/png', 10);
      raise exception 'Evidence accepted for a missing complaint';
    exception when foreign_key_violation then null;
    end;
    begin
      delete from public.complaint_categories where id=category;
      raise exception 'Deletion of a referenced category succeeded';
    exception when foreign_key_violation then null;
    end;

    begin
      update public.complaints set latitude = 91, longitude = 0 where id = complaint;
      raise exception 'Invalid latitude accepted';
    exception when check_violation then null;
    end;
    begin
      update public.complaints set duplicate_of = id where id = complaint;
      raise exception 'Self duplicate accepted';
    exception when check_violation then null;
    end;
    begin
      update public.complaints set jurisdiction_id = other_area where id = complaint;
      raise exception 'Mismatched department jurisdiction accepted';
    exception when foreign_key_violation then null;
    end;
    begin
      update public.complaints set citizen_id = other_citizen where id = complaint;
      raise exception 'Complaint owner was changed';
    exception when check_violation then null;
    end;
    begin
      update public.complaints set status = 'resolved' where id = complaint;
      raise exception 'Invalid status transition accepted';
    exception when check_violation then null;
    end;
    update public.complaints set status = 'in_progress' where id = complaint;
    update public.complaints set status = 'resolved' where id = complaint;
    if not exists (select 1 from public.complaints where id = complaint and resolved_at is not null) then
      raise exception 'Resolution timestamp missing';
    end if;
    update public.complaints set status = 'reopened' where id = complaint;
    if (select count(*) from public.complaint_status_history where complaint_id = complaint) <> 4 then
      raise exception 'Status history count did not match the transition sequence';
    end if;
    begin
      update public.complaint_status_history set remarks = 'tampered' where complaint_id = complaint;
      raise exception 'Audit history was writable';
    exception when sqlstate '55000' then null;
    end;
    begin
      insert into public.feedback (complaint_id, citizen_id, rating) values (complaint, other_citizen, 3);
      raise exception 'Feedback from non-owner accepted';
    exception when foreign_key_violation then null;
    end;
    begin
      insert into public.feedback (complaint_id, citizen_id, rating) values (complaint, citizen, 6);
      raise exception 'Invalid rating accepted';
    exception when check_violation then null;
    end;
    insert into public.feedback (complaint_id, citizen_id, rating) values (complaint, citizen, 4), (complaint, citizen, 5);
    insert into public.complaint_supports (complaint_id, citizen_id) values (complaint, other_citizen);
    begin
      insert into public.complaint_supports (complaint_id, citizen_id) values (complaint, other_citizen);
      raise exception 'Duplicate support accepted';
    exception when unique_violation then null;
    end;
    begin
      insert into public.ai_analysis_logs (complaint_id, analysis_type, confidence_score) values (complaint, 'test', 1.01);
      raise exception 'Invalid confidence accepted';
    exception when check_violation then null;
    end;
    begin
      insert into public.complaint_media (complaint_id, uploaded_by, storage_path, media_type, evidence_type, mime_type, file_size)
        values (complaint, citizen, 'rollback-only', 'image', 'initial_report', 'image/jpeg', -1);
      raise exception 'Negative media size accepted';
    exception when check_violation then null;
    end;
    begin
      set local role anon;
      perform id from public.complaints;
      raise exception 'Anonymous access succeeded';
    exception when insufficient_privilege then null;
    end;
    begin
      set local role authenticated;
      update public.profiles set role = 'admin' where id = citizen;
      raise exception 'Authenticated role escalation succeeded';
    exception when insufficient_privilege then null;
    end;
    raise sqlstate 'CC001' using message = 'Roll back successful smoke checks';
  exception when sqlstate 'CC001' then null;
  end;

  if exists (select 1 from auth.users where id in (citizen, other_citizen))
     or exists (select 1 from public.complaints where id = complaint) then
    raise exception 'Rollback fixtures unexpectedly survived';
  end if;
end;
$$;
