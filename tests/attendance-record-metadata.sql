do $$
declare
  actor uuid := gen_random_uuid();
  organization uuid;
  first_center uuid;
  second_center uuid;
  employee uuid;
  first_entry uuid;
  legacy_employee uuid;
  legacy_incident uuid;
  captured_center uuid;
  local_day date := (now() at time zone 'America/Mexico_City')::date;
begin
  insert into auth.users(id, email) values (actor, 'attendance-record-test@example.invalid');
  insert into public.organizations(name, created_by)
    values ('Registro de prueba', actor)
    returning id into organization;
  insert into public.organization_members(organization_id, user_id, role)
    values (organization, actor, 'owner');
  update public.billing_accounts set legacy_exempt = true where organization_id = organization;
  insert into public.work_centers(organization_id, name, address)
    values (organization, 'Centro Uno', 'Calle 1')
    returning id into first_center;
  insert into public.work_centers(organization_id, name, address)
    values (organization, 'Centro Dos', 'Calle 2')
    returning id into second_center;
  insert into public.employees(organization_id, name, phone, role, employee_number, department, work_center_id)
    values (organization, 'Empleado Prueba', '5215550000001', 'Operador', 'EMP-01', 'Operaciones', first_center)
    returning id into employee;

  begin
    insert into public.employees(organization_id, name, phone, role, employee_number, work_center_id)
      values (organization, 'Otro Empleado', '5215550000002', 'Operador', 'emp-01', first_center);
    raise exception 'Expected duplicate employee number to be rejected';
  exception when unique_violation then
    null;
  end;

  insert into public.clock_entries(organization_id, employee_id, type, source, timestamp)
    values (organization, employee, 'in', 'manual', now())
    returning id, work_center_id into first_entry, captured_center;
  if captured_center <> first_center then
    raise exception 'Clock entry did not snapshot the assigned work center';
  end if;

  update public.employees set work_center_id = second_center where id = employee;
  insert into public.clock_entries(organization_id, employee_id, type, source, timestamp)
    values (organization, employee, 'out', 'manual', now() + interval '1 minute')
    returning work_center_id into captured_center;
  if captured_center <> second_center then
    raise exception 'Clock entry did not use the updated work-center assignment';
  end if;
  if (select work_center_id from public.clock_entries where id = first_entry) <> first_center then
    raise exception 'A later assignment change altered historical attendance';
  end if;

  insert into public.attendance_incidents(organization_id, employee_id, incident_date, incident_type, scheduled_at, source)
    values (organization, employee, local_day, 'vacation', now(), 'manual')
    returning work_center_id into captured_center;
  if captured_center <> second_center then
    raise exception 'Attendance incident did not snapshot the assigned work center';
  end if;

  if not exists (
    select 1 from public.employee_work_center_assignments
    where employee_id = employee and work_center_id = second_center
      and starts_on <= local_day and (ends_on is null or ends_on >= local_day)
  ) then
    raise exception 'Current work-center assignment was not retained';
  end if;

  insert into public.employees(organization_id, name, phone, role, employee_number)
    values (organization, 'Empleado Histórico', '5215550000003', 'Operador', 'EMP-03')
    returning id into legacy_employee;
  insert into public.attendance_incidents(organization_id, employee_id, incident_date, incident_type, scheduled_at, source)
    values (organization, legacy_employee, local_day - 1, 'permission', now(), 'manual')
    returning id, work_center_id into legacy_incident, captured_center;
  if captured_center is not null then
    raise exception 'A historical incident without an assignment should not receive a guessed center';
  end if;

  perform set_config('request.jwt.claim.sub', actor::text, true);
  begin
    update public.attendance_incidents
    set work_center_id = first_center, work_center_assignment_reason = '   '
    where id = legacy_incident;
    raise exception 'Expected a short assignment reason to be rejected';
  exception when check_violation then
    null;
  end;
  update public.attendance_incidents
  set work_center_id = first_center,
      work_center_assignment_reason = 'Confirmado con la bitácora del centro.'
  where id = legacy_incident;

  if not exists (
    select 1 from public.journey_audit
    where organization_id = organization
      and entity = 'attendance_incidents'
      and entity_id = legacy_incident::text
      and operation = 'UPDATE'
      and actor_id = actor
      and old_value->>'work_center_id' is null
      and new_value->>'work_center_id' = first_center::text
      and new_value->>'work_center_assignment_reason' = 'Confirmado con la bitácora del centro.'
  ) then
    raise exception 'Historical center assignment was not audited with actor, reason, and old/new values';
  end if;
end
$$;
