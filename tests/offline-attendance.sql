do $$
declare
  actor uuid := gen_random_uuid();
  organization uuid;
  employee uuid;
  entry uuid;
begin
  insert into auth.users(id, email) values (actor, 'offline-attendance-test@example.invalid');
  insert into public.organizations(name, created_by) values ('Offline regression', actor) returning id into organization;
  insert into public.organization_members(organization_id, user_id, role) values (organization, actor, 'owner');
  update public.billing_accounts set legacy_exempt = true where organization_id = organization;
  insert into public.employees(organization_id, name, phone) values (organization, 'Offline worker', '5215550000099') returning id into employee;
  perform set_config('request.jwt.claim.sub', actor::text, true);

  begin
    insert into public.clock_entries(organization_id, employee_id, type, source, offline_client_id)
      values (organization, employee, 'in', 'manual', gen_random_uuid());
    raise exception 'TEST FAILED: offline capture without reason was accepted';
  exception when raise_exception then
    if sqlerrm like 'TEST FAILED:%' then raise; end if;
  end;

  insert into public.clock_entries(organization_id, employee_id, type, source, correction_note, offline_client_id)
    values (organization, employee, 'in', 'manual', 'Captura registrada sin conexión', gen_random_uuid())
    returning id into entry;
  if (select offline_recorded_by from public.clock_entries where id = entry) is distinct from actor then
    raise exception 'TEST FAILED: offline capture actor was not recorded';
  end if;
  begin
    insert into public.clock_entries(organization_id, employee_id, type, source, correction_note, offline_client_id)
      values (organization, employee, 'out', 'manual', 'Captura registrada sin conexión', (select offline_client_id from public.clock_entries where id = entry));
    raise exception 'TEST FAILED: duplicate offline client id was accepted';
  exception when unique_violation then
    null;
  end;
end
$$;
