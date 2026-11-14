-- Synthetic, isolated records for a completed formal attendance report.
-- Run through scripts/test-database.mjs; the surrounding transaction rolls back.
do $$
declare
  actor uuid := gen_random_uuid();
  org uuid;
  center uuid;
  employee uuid;
  report_day date := ((now() at time zone 'America/Mexico_City')::date - 14);
  report_start timestamptz;
begin
  report_start := (report_day + time '08:00') at time zone 'America/Mexico_City';
  insert into auth.users(id, email) values (actor, actor::text || '@formal-test.invalid');
  insert into public.organizations(name, created_by, legal_name, rfc, imss_employer_registration)
    values ('Empresa DEMO — registro formal', actor, 'Empresa Demostración S.A. de C.V.', 'AAA010101AAA', 'Y12-34567-10-1')
    returning id into org;
  insert into public.organization_members(organization_id, user_id, role)
    values (org, actor, 'owner');
  update public.billing_accounts set legacy_exempt = true where organization_id = org;
  insert into public.work_centers(organization_id, name, address)
    values (org, 'Centro DEMO', 'Domicilio ficticio para pruebas')
    returning id into center;
  insert into public.employees(organization_id, name, phone, pin, active, role, employee_number, department, work_center_id)
    values (org, 'Colaborador DEMO', '5215550000099', '0000', true, 'Operador de prueba', 'DEMO-001', 'Operaciones DEMO', center)
    returning id into employee;
  delete from public.employee_work_center_assignments where employee_id = employee;
  insert into public.employee_work_center_assignments(organization_id, employee_id, work_center_id, starts_on)
    values (org, employee, center, report_day);
  insert into public.work_schedules(organization_id, name, weekday, starts_at, ends_at, grace_minutes, effective_from)
    values (org, 'Turno DEMO', extract(dow from report_day)::smallint, '08:00', '17:00', 10, report_day);
  insert into public.employee_schedule_assignments(organization_id, employee_id, schedule_name, starts_on)
    values (org, employee, 'Turno DEMO', report_day);
  perform set_config('request.jwt.claim.sub', actor::text, true);
  insert into public.clock_entries(organization_id, employee_id, type, source, timestamp, correction_note)
    values (org, employee, 'in', 'manual', report_start, 'Registro sintético de prueba') ;
  insert into public.clock_entries(organization_id, employee_id, type, source, timestamp, correction_note)
    values (org, employee, 'out', 'manual', report_start + interval '9 hours', 'Registro sintético de prueba');
  insert into public.attendance_incidents(organization_id, employee_id, incident_date, incident_type, scheduled_at, source, status, resolved_at, resolution_note)
    values (org, employee, report_day, 'missing_check_in', report_start, 'manual', 'resolved', now(), 'Incidencia sintética resuelta de prueba');

  if report_day >= (now() at time zone 'America/Mexico_City')::date then
    raise exception 'TEST FAILED: sample report period is not closed';
  end if;
  if exists (select 1 from public.clock_entries where organization_id = org and work_center_id is null)
     or exists (select 1 from public.attendance_incidents where organization_id = org and work_center_id is null) then
    raise exception 'TEST FAILED: sample record is missing its captured center';
  end if;
  if exists (
    select 1 from public.employees
    where organization_id = org and active
      and (work_center_id is null or nullif(trim(employee_number), '') is null or nullif(trim(role), '') is null)
  ) then
    raise exception 'TEST FAILED: active sample employee lacks formal register fields';
  end if;
  if not exists (
    select 1 from public.organizations
    where id = org and nullif(trim(legal_name), '') is not null
      and rfc ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$'
      and nullif(trim(imss_employer_registration), '') is not null
  ) then
    raise exception 'TEST FAILED: sample organization lacks formal register identity';
  end if;
end
$$;
select 'formal attendance sample is closed, centered, assigned, and complete' as result;
