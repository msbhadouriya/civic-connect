begin;
do $$
declare
  actor uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  case_id uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  op uuid := gen_random_uuid();
  receipt uuid;
  role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(role_name,'civic_private.store_ai_receipt(uuid,uuid,uuid,text,uuid,text,integer)','EXECUTE')
      or has_table_privilege(role_name,'civic_private.ai_receipts','SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'Private AI capability leaked';
    end if;
  end loop;
  insert into auth.users(id,email_confirmed_at,raw_user_meta_data) values(actor,now(),'{}'),(outsider,now(),'{}');
  insert into public.complaint_categories(id,name,slug,is_active) values(category,'Synthetic AI test','test-'||category,true);
  insert into public.complaints(id,complaint_number,citizen_id,category_id,title,description,latitude,longitude)
    values(case_id,'TEST-'||case_id,actor,category,'Synthetic fixture','Synthetic fixture',0,0);
  receipt := civic_private.store_ai_receipt(op,case_id,actor,'gemini-test',category,'LOW',123);
  if receipt is distinct from civic_private.store_ai_receipt(op,case_id,actor,'gemini-test',category,'LOW',456)
    or (select count(*) from public.ai_analysis_logs where id=receipt and error_message is null)<>1 then
    raise exception 'AI receipt did not replay safely';
  end if;
  begin
    perform civic_private.store_ai_receipt(op,case_id,actor,'gemini-test',category,'HIGH',123);
    raise exception 'Conflicting receipt accepted';
  exception when sqlstate 'CF409' then null;
  end;
  begin
    perform civic_private.store_ai_receipt(op,case_id,outsider,'gemini-test',category,'LOW',123);
    raise exception 'Foreign receipt accepted';
  exception when sqlstate 'CG404' then null;
  end;
  if (select count(*) from public.ai_analysis_logs a where a.complaint_id=case_id)<>1 then
    raise exception 'Duplicate AI receipt';
  end if;
end;
$$;
rollback;
