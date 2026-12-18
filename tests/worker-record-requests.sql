-- Execute after the migration in the SAME transaction, then ROLLBACK.
-- Creates only transaction-local fixtures; no real employee data is touched.
do $$
declare
  admin_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  org uuid:=gen_random_uuid(); emp uuid:=gen_random_uuid(); other_emp uuid:=gen_random_uuid();
  recent_in uuid; old_in uuid; result jsonb; req uuid; correction uuid;
  event_at timestamptz:=now();
begin
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_id,admin_id||'@test.invalid',now()),(outsider,outsider||'@test.invalid',now());
  insert into public.organizations(id,name,created_by,time_zone) values(org,'Rollback worker records test',admin_id,'America/Mexico_City');
  update public.billing_accounts set legacy_exempt=true;
  insert into public.organization_members(organization_id,user_id,role) values(org,admin_id,'owner');
  insert into public.employees(id,name,phone,organization_id,whatsapp_opt_in_at) values
    (emp,'Rollback worker','525500000001',org,now()),
    (other_emp,'Other worker','525500000002',org,now());
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note)
    values(org,emp,'in',event_at-interval '2 days','manual','Original test') returning id into recent_in;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note)
    values(org,emp,'in',event_at-interval '20 days','manual','Old test') returning id into old_in;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note)
    values(org,other_emp,'in',event_at-interval '1 day','manual','Other test');

  -- Consulta: solo registros propios de los últimos 15 días.
  result:=public.whatsapp_worker_records(emp,'525500000001','evt-records-1',event_at,'MIS REGISTROS');
  if result->>'status'<>'records' or jsonb_array_length(result->'entries')<>1
     or (result->'entries'->0->>'id')::uuid<>recent_in then
    raise exception 'TEST FAILED: records query leaked or missed entries: %',result;
  end if;
  -- Teléfono ajeno no consulta nada.
  result:=public.whatsapp_worker_records(emp,'525500000002','evt-records-2',event_at,'MIS REGISTROS');
  if result->>'status'<>'unavailable' then raise exception 'TEST FAILED: foreign phone consulted records'; end if;

  -- Flujo CORREGIR completo dentro de la ventana de 15 días.
  result:=public.whatsapp_worker_records(emp,'525500000001','evt-corr-1',event_at,'CORREGIR');
  if result->>'status'<>'ask_entry' or jsonb_array_length(result->'entries')<>1 then
    raise exception 'TEST FAILED: correction list wrong: %',result;
  end if;
  result:=public.whatsapp_worker_records(emp,'525500000001','evt-corr-2',event_at+interval '1 minute','1');
  if result->>'status'<>'ask_change' then raise exception 'TEST FAILED: entry choice wrong: %',result; end if;
  result:=public.whatsapp_worker_records(emp,'525500000001','evt-corr-3',event_at+interval '2 minutes',
    'ENTRADA '||to_char((event_at-interval '2 days') at time zone 'America/Mexico_City','DD/MM/YYYY')||' 08:05');
  if result->>'status'<>'ask_reason' then raise exception 'TEST FAILED: change step wrong: %',result; end if;
  result:=public.whatsapp_worker_records(emp,'525500000001','evt-corr-4',event_at+interval '3 minutes','Llegué 8:05 y marcó tarde');
  if result->>'status'<>'submitted' then raise exception 'TEST FAILED: submit wrong: %',result; end if;
  req:=(result->>'request_id')::uuid;
  if not exists(select 1 from public.worker_record_requests where id=req and status='pending'
      and clock_entry_id=recent_in and requested_at<=deadline_at) then
    raise exception 'TEST FAILED: pending request not stored';
  end if;
  -- Reintento del mismo evento de Meta no duplica.
  result:=public.whatsapp_worker_records(emp,'525500000001','evt-corr-4',event_at+interval '3 minutes','Llegué 8:05 y marcó tarde');
  if result->>'status'<>'duplicate' then raise exception 'TEST FAILED: provider retry duplicated request'; end if;

  -- Un externo no puede revisar; el admin aprueba y se anexa la corrección.
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.review_worker_record_request(req,'approved','ok');
    raise exception 'TEST FAILED: outsider reviewed request';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  result:=public.review_worker_record_request(req,'approved','Verificado con supervisión');
  correction:=(result->>'correction_entry_id')::uuid;
  if correction is null
     or not exists(select 1 from public.clock_entries where id=recent_in)
     or not exists(select 1 from public.clock_entries where id=correction and correction_of_entry_id=recent_in)
     or exists(select 1 from public.effective_clock_entries where id=recent_in)
     or not exists(select 1 from public.effective_clock_entries where id=correction)
     or not exists(select 1 from public.worker_record_requests where id=req and status='approved' and reviewed_by=admin_id)
     or not exists(select 1 from public.journey_audit where entity='worker_record_requests' and entity_id=req::text) then
    raise exception 'TEST FAILED: approval did not append traceable correction';
  end if;
  begin
    perform public.review_worker_record_request(req,'rejected','tarde');
    raise exception 'TEST FAILED: double review allowed';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;

  -- Fuera de la ventana de 15 días no se ofrece el registro viejo.
  result:=public.whatsapp_worker_records(emp,'525500000001','evt-corr-5',event_at+interval '1 hour','CORREGIR');
  if result->>'status'='ask_entry' and (result->'entries') @> jsonb_build_array(jsonb_build_object('id',old_in)) then
    raise exception 'TEST FAILED: entry older than 15 days offered for correction';
  end if;
  perform set_config('request.jwt.claim.sub','',true);
end $$;
select 'worker records consultation, 15-day correction request and admin approval assertions passed' as result;
