-- Run inside a transaction and roll back. Requires all migrations.
do $$
declare
  owner_id uuid:=gen_random_uuid(); org uuid:=gen_random_uuid(); emp uuid:=gen_random_uuid(); other_emp uuid:=gen_random_uuid();
  first_in uuid; departure uuid; correction uuid; incident uuid; snap jsonb; revision text; payload jsonb; coverage jsonb;
  day date; week_day int; job_count int;
begin
  insert into auth.users(id,email) values(owner_id,owner_id||'@test.invalid');
  insert into public.organizations(id,name,created_by) values(org,'Attendance regression',owner_id);
  update public.billing_accounts set legacy_exempt=true; -- Regression fixtures retain pre-billing access.
  insert into public.organization_members values(org,owner_id,'owner',now());
  insert into public.employees(id,name,phone,organization_id,created_at) values(emp,'Worker',emp::text,org,now()-interval '30 days'),(other_emp,'Large snapshot',other_emp::text,org,now()-interval '30 days');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'in',now()-interval '5 hours','manual','Regression entry') returning id into first_in;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'break_start',now()-interval '4 hours','manual','Regression pause');
  begin
    update public.employees set active=false where id=emp;
    raise exception 'TEST FAILED: pause allowed deactivation';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'break_end',now()-interval '3 hours','manual','Regression resume');
  begin
    update public.employees set active=false where id=emp;
    raise exception 'TEST FAILED: resume allowed deactivation';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'out',now()-interval '2 hours','manual','Regression exit') returning id into departure;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,is_demo,correction_note) values(org,emp,'in',now()-interval '1 hour','manual',true,'Demo must be ignored');
  update public.employees set active=false where id=emp;
  begin
    insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,provider_message_id) values(org,emp,'in',now(),'whatsapp',gen_random_uuid()::text);
    raise exception 'TEST FAILED: inactive WhatsApp accepted';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  update public.employees set active=true where id=emp;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note,correction_of_entry_id,correction_action)
    values(org,emp,'out',now()-interval '2 hours','manual','Void departure',departure,'void');
  begin
    update public.employees set active=false where id=emp;
    raise exception 'TEST FAILED: voided exit allowed deactivation';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'out',now()-interval '30 minutes','manual','Close effective shift');
  update public.employees set active=false where id=emp;

  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note)
    select org,other_emp,case when n%2=0 then 'out' else 'in' end,now()-interval '2 days'+n*interval '1 second','manual','Pagination regression' from generate_series(1,1002) n;
  snap:=public.attendance_snapshot(org);
  if (select count(*) from jsonb_array_elements(snap->'entries') e where e->>'employee_id'=other_emp::text)<>1002 then raise exception 'TEST FAILED: snapshot row truncation'; end if;

  day:=(now() at time zone 'America/Mexico_City')::date;
  coverage:=jsonb_build_array(jsonb_build_object('employee_id',other_emp,'incident_date',day));
  payload:=jsonb_build_array(jsonb_build_object('employee_id',other_emp,'incident_date',day,'incident_type','late_arrival','scheduled_at',now()-interval '2 hours','related_entry_id',null));
  revision:=public.journey_revision(org);
  perform public.sync_attendance_incidents(org,revision,payload,coverage);
  select id into incident from public.attendance_incidents where employee_id=other_emp and incident_type='late_arrival';
  if incident is null then raise exception 'TEST FAILED: incident missing'; end if;
  begin
    perform public.sync_attendance_incidents(org,revision,'[]',coverage);
    raise exception 'TEST FAILED: stale detector committed';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  perform public.sync_attendance_incidents(org,public.journey_revision(org),'[]',coverage);
  if (select status from public.attendance_incidents where id=incident)<>'resolved' then raise exception 'TEST FAILED: corrected late incident stayed open'; end if;
  if (select state from public.incident_notification_jobs where incident_id=incident)<>'cancelled' then raise exception 'TEST FAILED: corrected incident notification not cancelled'; end if;
  -- Manual decisions survive recalculation.
  update public.attendance_incidents set status='excused',resolution_note='Approved by owner',resolved_at=now() where id=incident;
  perform public.sync_attendance_incidents(org,public.journey_revision(org),payload,coverage);
  if (select status from public.attendance_incidents where id=incident)<>'excused' then raise exception 'TEST FAILED: manual decision overwritten'; end if;

  -- Separate pending incident: claiming twice never returns the same job.
  payload:=jsonb_build_array(jsonb_build_object('employee_id',other_emp,'incident_date',day,'incident_type','missing_check_out','scheduled_at',now()-interval '1 hour','related_entry_id',null));
  perform public.sync_attendance_incidents(org,public.journey_revision(org),payload,coverage);
  select count(*) into job_count from public.claim_incident_notifications(20) where organization_id=org;
  if job_count<>1 then raise exception 'TEST FAILED: wrong number of claimed jobs: %',job_count; end if;
  if exists(select 1 from public.claim_incident_notifications(20) where organization_id=org) then raise exception 'TEST FAILED: duplicate claim'; end if;
  if has_function_privilege('authenticated','public.attendance_snapshot(uuid)','execute') then raise exception 'TEST FAILED: worker can read service snapshot'; end if;
  if has_function_privilege('anon','public.sync_attendance_incidents(uuid,text,jsonb,jsonb)','execute') then raise exception 'TEST FAILED: anonymous sync'; end if;
  if exists(select 1 from pg_policies where schemaname='public' and policyname like 'anon_%') then raise exception 'TEST FAILED: legacy open policies remain'; end if;
  perform set_config('request.jwt.claim.sub','',true);
end $$;
select 'attendance lifecycle, snapshot, stale detection, reconciliation, queue and access assertions passed' as result;
