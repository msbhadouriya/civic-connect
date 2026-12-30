-- All profile fixtures roll back. Storage object metadata is never inserted or deleted.
do $$
declare
  citizen uuid := gen_random_uuid();
  other_citizen uuid := gen_random_uuid();
  own_path text := citizen || '/92a822f7-2848-4d81-8bdb-b3205e8e57e4.webp';
  free_path text := citizen || '/4eb4546f-6710-4cd9-83c8-7da57594de1c.png';
  other_path text := other_citizen || '/92a822f7-2848-4d81-8bdb-b3205e8e57e4.webp';
  rule record;
  allowed boolean;
  predicate text;
begin
  if (select count(*) from storage.buckets where
      id in ('avatars','complaint-evidence','additional-evidence','resolution-evidence')
      and not public
      and file_size_limit=case when id='avatars' then 2097152 else 5242880 end
      and allowed_mime_types @> array['image/jpeg','image/png','image/webp']
      and cardinality(allowed_mime_types)=3) <> 4 then
    raise exception 'Bucket privacy or limits do not match the specification';
  end if;
  if not (select relrowsecurity from pg_class where oid='storage.objects'::regclass) then
    raise exception 'Storage RLS is not enabled';
  end if;
  if (select count(*) from pg_policies where schemaname='storage' and tablename='objects') <> 5
     or (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('Admin field evidence upload','Admin field evidence read'))<>2
     or exists(select 1 from pg_policies where schemaname='storage' and tablename='objects'
       and (roles <> array['authenticated']::name[] or cmd not in ('SELECT','INSERT','DELETE'))) then
    raise exception 'Unexpected Storage access policy';
  end if;
  if has_function_privilege('anon','public.civic_set_avatar(text,text)','execute')
     or has_column_privilege('authenticated','public.profiles','avatar_path','update')
     or has_column_privilege('authenticated','public.profiles','role','update') then
    raise exception 'Unexpected direct profile or anonymous avatar privilege';
  end if;

  begin
    insert into auth.users (id, email_confirmed_at) values (citizen,now()),(other_citizen,now());
    -- This checks reference/deletion rules only; no Storage object is synthesized.
    update public.profiles set avatar_path=own_path where id=citizen;
    begin
      update public.profiles set avatar_path=other_path where id=citizen;
      raise exception 'Cross-user reference accepted by constraint';
    exception when check_violation then null;
    end;

    perform set_config('request.jwt.claim.sub',citizen::text,true);
    for rule in select policyname, cmd, qual, with_check from pg_policies where schemaname='storage' and tablename='objects' loop
      predicate:=coalesce(rule.qual,rule.with_check);
      set local role authenticated;
      execute 'select '||predicate||' from (values ($1,$2,$3)) as candidate(bucket_id, owner_id, name)'
        into allowed using 'avatars',citizen::text,free_path;
      if allowed is distinct from (rule.policyname not in ('Admin field evidence upload','Admin field evidence read')) then raise exception 'Unexpected avatar path access by %',rule.policyname; end if;
      execute 'select '||predicate||' from (values ($1,$2,$3)) as candidate(bucket_id, owner_id, name)'
        into allowed using 'avatars',other_citizen::text,other_path;
      if coalesce(allowed,false) then raise exception 'Cross-user access passed %',rule.policyname; end if;
      execute 'select '||predicate||' from (values ($1,$2,$3)) as candidate(bucket_id, owner_id, name)'
        into allowed using 'avatars',citizen::text,citizen||'/../invalid.svg';
      if coalesce(allowed,false) then raise exception 'Invalid path passed %',rule.policyname; end if;
      foreach predicate in array array['complaint-evidence','additional-evidence','resolution-evidence'] loop
        execute 'select '||coalesce(rule.qual,rule.with_check)||' from (values ($1,$2,$3)) as candidate(bucket_id, owner_id, name)'
          into allowed using predicate,citizen::text,free_path;
        if coalesce(allowed,false) then raise exception 'Evidence bucket accessible under %',rule.policyname; end if;
      end loop;
      reset role;
    end loop;

    set local role authenticated;
    if public.civic_avatar_may_delete(own_path) or public.civic_avatar_may_delete(other_path) then
      raise exception 'Active reference or another user object could be deleted';
    end if;
    if public.civic_set_avatar(own_path,other_path)
      or public.civic_set_avatar(own_path,free_path)
      or public.civic_set_avatar(null,null) then
      raise exception 'Foreign, nonexistent or stale reference accepted';
    end if;
    if not public.civic_set_avatar(own_path,null) or not public.civic_avatar_may_delete(own_path) then
      raise exception 'Valid reference removal failed';
    end if;
    reset role;
    raise sqlstate 'CC024' using message='Rollback successful storage checks';
  exception when sqlstate 'CC024' then null;
  end;
  if exists (select 1 from auth.users where id in (citizen,other_citizen)) then
    raise exception 'Unexpected persistent fixtures';
  end if;
end;
$$;
