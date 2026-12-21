create table civic_private.ai_receipts (
  operation_id uuid primary key,
  analysis_id uuid not null unique references public.ai_analysis_logs(id)
);

alter table civic_private.ai_receipts enable row level security;
revoke all on civic_private.ai_receipts from public, anon, authenticated, service_role;

create function civic_private.store_ai_receipt(
  operation uuid, case_id uuid, actor uuid, model text, category uuid, severity text, duration_ms integer
) returns uuid
language plpgsql security definer set search_path=''
as $$
declare
  prior public.ai_analysis_logs%rowtype;
  result uuid;
  metadata jsonb;
begin
  if operation is null or model is null or model !~ '^gemini-[a-z0-9.-]{1,70}$'
    or severity is null or severity not in ('LOW','MODERATE','HIGH','POTENTIALLY_URGENT','UNKNOWN')
    or duration_ms is null or duration_ms not between 0 and 120000 then
    raise exception 'Invalid AI receipt' using errcode='22023';
  end if;
  perform 1 from public.profiles p join auth.users u on u.id=p.id
    where p.id=actor and p.role='citizen' and p.account_status='active' and u.email_confirmed_at is not null
    for share of p,u;
  if not found then raise exception 'AI receipt is unavailable' using errcode='CG404'; end if;
  perform 1 from public.complaints c where c.id=case_id and c.citizen_id=actor for share;
  if not found then raise exception 'AI receipt is unavailable' using errcode='CG404'; end if;
  metadata := jsonb_build_object('schemaVersion',1,'promptVersion',1,'advisorySeverity',severity);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('civic:ai:'||operation::text,0));
  select a.* into prior from civic_private.ai_receipts r join public.ai_analysis_logs a on a.id=r.analysis_id
    where r.operation_id=operation;
  if found then
    if (prior.complaint_id,prior.model_name,prior.detected_category,prior.response_metadata) is distinct from
      (case_id,model,category,metadata) then
      raise exception 'Operation already used' using errcode='CF409';
    end if;
    return prior.id;
  end if;
  if category is not null then
    perform 1 from public.complaint_categories c where c.id=category and c.is_active for share;
    if not found then raise exception 'Category unavailable' using errcode='22023'; end if;
  end if;
  insert into public.ai_analysis_logs(complaint_id,analysis_type,model_name,detected_category,analysis_status,
      processing_time_ms,response_metadata)
    values(case_id,'image_advisory',model,category,'completed',duration_ms,metadata)
    returning id into result;
  insert into civic_private.ai_receipts(operation_id,analysis_id) values(operation,result);
  return result;
end;
$$;

revoke all on function civic_private.store_ai_receipt(uuid,uuid,uuid,text,uuid,text,integer)
  from public, anon, authenticated, service_role;
