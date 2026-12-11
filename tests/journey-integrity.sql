-- Execute after the migration in the SAME transaction, then ROLLBACK.
-- Creates only transaction-local fixtures; no real employee data is touched.
do $$
declare
  admin_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  org uuid:=gen_random_uuid(); emp uuid:=gen_random_uuid(); first_in uuid; last_out uuid; correction uuid; bundle jsonb; old_hash text; revision text;
begin
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_id,admin_id||'@test.invalid',now()),(outsider,outsider||'@test.invalid',now());
  insert into public.organizations(id,name,created_by,time_zone) values(org,'Rollback integrity test',admin_id,'America/Mexico_City');
  update public.billing_accounts set legacy_exempt=true; -- Regression fixtures retain pre-billing access.
  insert into public.organization_members(organization_id,user_id,role) values(org,admin_id,'owner');
  insert into public.employees(id,name,phone,organization_id) values(emp,'Rollback worker',emp::text,org);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'in','2026-10-19T08:00:00-06:00','manual','Original test') returning id into first_in;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'out','2026-10-19T17:00:00-06:00','manual','Original test') returning id into last_out;
  begin
    update public.clock_entries set timestamp=now() where id=first_in;
    raise exception 'TEST FAILED: update was allowed';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  begin
    delete from public.clock_entries where id=first_in;
    raise exception 'TEST FAILED: delete was allowed';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  begin
    insert into public.clock_entries(organization_id,employee_id,type,timestamp,source) values(org,emp,'in',now(),'manual');
    raise exception 'TEST FAILED: manual event without reason was allowed';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note,correction_of_entry_id)
    values(org,emp,'in','2026-10-19T09:00:00-06:00','manual','Correct test',first_in) returning id into correction;
  if (select count(*) from public.clock_entries where employee_id=emp)<>3 or (select count(*) from public.effective_clock_entries where employee_id=emp)<>2 then raise exception 'TEST FAILED: correction lost its original or is double counted'; end if;
  if (select recorded_by from public.clock_entries where id=correction)<>admin_id then raise exception 'TEST FAILED: wrong recorded author'; end if;
  if not exists(select 1 from public.journey_audit where entity_id=correction::text and actor_id=admin_id) then raise exception 'TEST FAILED: missing audit'; end if;
  insert into public.work_schedules(organization_id,name,weekday,starts_at,ends_at,grace_minutes,effective_from) values(org,'A',1,'08:00','17:00',10,'2026-10-01');
  insert into public.employee_schedule_assignments(organization_id,employee_id,schedule_name,starts_on) values(org,emp,'A','2026-10-01');
  begin
    insert into public.employee_schedule_assignments(organization_id,employee_id,schedule_name,starts_on) values(org,emp,'A','2026-10-10');
    raise exception 'TEST FAILED: overlapping assignment';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  bundle:=public.journey_bundle(emp,'2026-10-19'); old_hash:=bundle->>'fingerprint';
  if old_hash is null then raise exception 'TEST FAILED: administrator could not review journey bundle'; end if;
  if to_regclass('public.worker_accounts') is not null
    or to_regprocedure('public.link_worker_account(uuid,text)') is not null
    or to_regprocedure('public.my_worker_profiles()') is not null
    or to_regprocedure('public.review_my_journey(uuid,date,text,text,text)') is not null then
    raise exception 'TEST FAILED: worker access objects remain enabled';
  end if;
  if exists(select 1 from pg_policies where schemaname='public' and tablename='journey_reviews'
      and policyname='journey_reviews_read' and qual ilike '%worker_user_id%') then
    raise exception 'TEST FAILED: worker review read policy remains enabled';
  end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.journey_bundle(emp,'2026-10-19');
    raise exception 'TEST FAILED: outsider read company data';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  revision := public.journey_revision(org);
  perform public.review_overtime(emp,'2026-10-19','approved',1,revision);
  begin
    perform public.review_overtime(emp,'2026-10-19','rejected',1,revision);
    raise exception 'TEST FAILED: stale overtime revision accepted';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note,correction_of_entry_id)
    values(org,emp,'out','2026-10-19T18:00:00-06:00','manual','Exit correction',last_out);
  if exists(select 1 from public.overtime_approvals where employee_id=emp) then raise exception 'TEST FAILED: approval not invalidated after correction'; end if;
  -- Journey bundle and reviews are now restricted to organization admins.
  insert into public.clock_entries(organization_id,employee_id,type,timestamp,source,correction_note) values(org,emp,'in','2026-10-20T08:00:00-06:00','manual','Open shift test');
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.journey_bundle(emp,'2026-10-20');
    raise exception 'TEST FAILED: non-member accessed journey bundle';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  -- Real RLS role: non-members cannot read company attendance or audit data.
  execute 'set local role authenticated';
  if exists(select 1 from public.clock_entries where employee_id=emp) then raise exception 'TEST FAILED: worker raw RLS leak'; end if;
  if exists(select 1 from public.journey_audit where organization_id=org) then raise exception 'TEST FAILED: worker audit RLS leak'; end if;
  if exists(select 1 from public.journey_reviews where employee_id=emp) then raise exception 'TEST FAILED: non-member review RLS leak'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','',true);
end $$;
select 'integrity, correction, admin authorization, overtime and worker access revocation assertions passed' as result;
