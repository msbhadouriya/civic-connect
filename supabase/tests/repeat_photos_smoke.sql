do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid();
 cat uuid; fingerprint text:=repeat('a',64); k text:=gen_random_uuid()::text;
 item record; first_id uuid; media uuid; result jsonb; owner_id uuid;
begin
 begin
  insert into auth.users(id,email_confirmed_at,raw_user_meta_data) values (a,now(),'{}'),(b,now(),'{}'),(admin_id,now(),'{}');
  update public.profiles set role='admin' where id=admin_id;
  select id into strict cat from public.complaint_categories where is_active limit 1;
  foreach owner_id in array array[a,b] loop
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    set local role authenticated;
    if public.civic_own_photo(fingerprint) is not null then raise exception 'cross-account disclosure'; end if;
    select * into strict item from public.civic_submit_photo_report(fingerprint,k,k,'Test report',cat,23.25,77.41);
    first_id:=item.id;
    select * into strict item from public.civic_submit_photo_report(fingerprint,k,k,'Test report',cat,23.25,77.41);
    if not item.replayed or first_id<>item.id then raise exception 'retry created another report'; end if;
    begin
      perform public.civic_submit_photo_report(fingerprint,k||'2',k,'Test report',cat,23.25,77.41);
      raise exception 'parallel claim accepted';
    exception when sqlstate 'CC411' then null; end;
    reset role;
    insert into public.complaint_media(complaint_id,uploaded_by,storage_path,media_type,evidence_type,mime_type,file_size,width,height)
      values(item.id,owner_id,owner_id||'/'||item.id||'/'||gen_random_uuid()||'.webp','image','initial_report','image/webp',100,10,10) returning id into media;
    insert into civic_private.evidence_uploads(id,complaint_id,actor,key_hash,evidence_type,original_hash,processed_hash,original_mime,original_size,original_width,original_height,processed_size,width,height,state,media_id)
      values(gen_random_uuid(),item.id,owner_id,decode(fingerprint,'hex'),'initial_report',fingerprint,fingerprint,'image/png',100,10,10,100,10,10,'completed',media);
    set local role authenticated;
    if public.civic_own_photo(fingerprint) is distinct from item.id then raise exception 'missing photo'; end if;
    begin
      perform public.civic_submit_photo_report(fingerprint,k||'3',k,'Test report',cat,23.25,77.41);
      raise exception 'repeat accepted';
    exception when sqlstate 'CC410' then null; end;
    reset role;
  end loop;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  set local role authenticated;
  result:=public.civic_admin_complaint_preview(false,0,k,null);
  if jsonb_array_length(result->'rows')<>2 or (result#>>'{rows,0,reporter_count}')::int is distinct from 2
    or (result#>'{rows,0}') ? 'citizen_id' then raise exception 'incorrect admin counts or disclosure'; end if;
  reset role;
  raise exception using errcode='ZX001',message='Rollback fixtures';
 exception when sqlstate 'ZX001' then null; end;
end $$;
