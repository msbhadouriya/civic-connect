-- SQL identity and service role simulation only. No Storage metadata or object writes.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  other_case uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  first record;
  replay record;
  test_function record;
  key text := 'evidence-test-'||gen_random_uuid();
  hash text := repeat('a',64);
begin
  for test_function in
    select oid from pg_proc where pronamespace='public'::regnamespace
      and proname in ('civic_reserve_evidence','civic_finalize_evidence','civic_flag_evidence_recovery',
        'civic_inspect_evidence_recovery','civic_resolve_evidence_download')
  loop
    if has_function_privilege('anon',test_function.oid,'execute')
      or has_function_privilege('authenticated',test_function.oid,'execute')
      or not has_function_privilege('service_role',test_function.oid,'execute') then
      raise exception 'Evidence RPC privilege mismatch';
    end if;
  end loop;
  if has_table_privilege('authenticated','civic_private.evidence_uploads','select,insert,update,delete')
    or has_column_privilege('authenticated','public.complaint_media','storage_path','select')
    or has_table_privilege('authenticated','public.complaint_media','insert,update,delete') then
    raise exception 'Evidence private boundary weakened';
  end if;

  begin
    insert into auth.users(id,email_confirmed_at) values(a,now()),(b,now());
    insert into public.complaint_categories(id,name,slug) values(category,'Fixture','test-'||category);
    insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description)
      values(c,'TEST-'||c,a,category,'Fixture','Rollback only'),
        (other_case,'TEST-'||other_case,b,category,'Fixture','Rollback only');
    perform set_config('request.jwt.claim.sub',a::text,true);
    set local role authenticated;
    perform width,height from public.complaint_media;
    begin
      perform public.civic_reserve_evidence(a,c,key,'initial_report',hash,hash,'image/png',10,1,1,10,1,1);
      raise exception 'Citizen executed trusted reservation';
    exception when insufficient_privilege then null; end;
    reset role;
    set local role service_role;
    select * into strict first from public.civic_reserve_evidence(a,c,key,'initial_report',hash,hash,'image/png',10,1,1,10,1,1);
    if first.operation_state<>'reserved' or first.bucket<>'complaint-evidence'
      or first.object_path<>a::text||'/'||c::text||'/'||first.operation_id::text||'.webp' then
      raise exception 'Invalid reservation receipt or managed path';
    end if;
    select * into strict replay from public.civic_reserve_evidence(a,c,key,'initial_report',hash,hash,'image/png',10,1,1,10,1,1);
    if replay.operation_state<>'pending' or replay.operation_id<>first.operation_id or replay.object_path is not null then
      raise exception 'Same-key request acquired second upload';
    end if;
    begin
      perform public.civic_reserve_evidence(a,c,key,'initial_report',repeat('b',64),hash,'image/png',10,1,1,10,1,1);
      raise exception 'Changed content reused key';
    exception when sqlstate 'CE410' then null; end;
    begin
      perform public.civic_reserve_evidence(a,c,key||'-extra','initial_report',hash,hash,'image/png',10,1,1,10,1,1);
      raise exception 'Primary quota ignored pending reservation';
    exception when sqlstate 'CE411' then null; end;
    begin
      perform public.civic_reserve_evidence(a,other_case,key,'additional_evidence',hash,hash,'image/png',10,1,1,10,1,1);
      raise exception 'Cross-owner reservation accepted';
    exception when sqlstate 'CE409' then null; end;
    begin
      perform public.civic_finalize_evidence(a,c,first.operation_id,hash);
      raise exception 'Missing Storage object finalized';
    exception when sqlstate 'CE412' then null; end;
    perform public.civic_flag_evidence_recovery(a,c,first.operation_id);
    select * into strict replay from public.civic_reserve_evidence(a,c,key,'initial_report',hash,hash,'image/png',10,1,1,10,1,1);
    if replay.operation_state<>'recovery' or exists(select 1 from public.civic_inspect_evidence_recovery(25)
      where operation_id=first.operation_id) then raise exception 'Recovery state or grace period invalid'; end if;
    reset role;

    update public.profiles set account_status='suspended' where id=a;
    set local role service_role;
    begin
      perform public.civic_reserve_evidence(a,c,key,'initial_report',hash,hash,'image/png',10,1,1,10,1,1);
      raise exception 'Restricted actor reused reservation';
    exception when sqlstate 'CE403' then null; end;
    reset role;
    if exists(select 1 from public.complaint_media where complaint_id=c)
      or not exists(select 1 from public.complaints where id=c and status='submitted') then
      raise exception 'Incomplete write produced media or changed complaint status';
    end if;
    raise sqlstate 'CC034' using message='Rollback successful evidence checks';
  exception when sqlstate 'CC034' then null;
  end;
  if exists(select 1 from auth.users where id in(a,b))
    or exists(select 1 from civic_private.evidence_uploads where complaint_id=c) then
    raise exception 'Evidence test left fixture rows';
  end if;
end;
$$;
