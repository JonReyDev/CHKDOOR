do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  org_a uuid;
  org_b uuid;
  employee_a uuid := gen_random_uuid();
  employee_b uuid := gen_random_uuid();
  result jsonb;
begin
  insert into auth.users(id, email, email_confirmed_at)
  values
    (owner_a, owner_a || '@test.invalid', now()),
    (owner_b, owner_b || '@test.invalid', now());

  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  select id into org_a
  from public.register_organization('Consent company A', 'America/Mexico_City', 'empresa', 5, '', owner_a || '@test.invalid', '');

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  select id into org_b
  from public.register_organization('Consent company B', 'America/Mexico_City', 'empresa', 5, '', owner_b || '@test.invalid', '');

  insert into public.employees(id, name, phone, organization_id)
  values
    (employee_a, 'Consent worker A', '+52 55 1234 5678', org_a),
    (employee_b, 'Consent worker B', '5215512345678', org_b);

  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  perform public.set_whatsapp_employee_consent(employee_a, org_a, true, 'Formato firmado, folio 23');
  if (select whatsapp_opt_in_at is null or whatsapp_opt_in_source <> 'Formato firmado, folio 23'
      from public.employees where id = employee_a) then
    raise exception 'TEST FAILED: admin opt-in not recorded with its source';
  end if;

  begin
    perform public.set_whatsapp_employee_consent(employee_b, org_b, true, 'Registro ajeno');
    raise exception 'TEST FAILED: another company admin changed consent';
  exception when insufficient_privilege then null;
  end;

  result := public.record_whatsapp_phone_opt_out('+52 55 1234 5678', 'wamid.opt-out-test', now());
  if result->>'status' <> 'recorded' then raise exception 'TEST FAILED: opt-out not recorded'; end if;
  if exists (select 1 from public.employees where phone_key = '525512345678' and whatsapp_opt_in_at is not null) then
    raise exception 'TEST FAILED: opt-out did not clear consent across companies';
  end if;
  if not exists (select 1 from public.whatsapp_phone_opt_outs where phone_key = '525512345678') then
    raise exception 'TEST FAILED: phone-level opt-out block missing';
  end if;
  result := public.record_whatsapp_phone_opt_out('+52 55 1234 5678', 'wamid.opt-out-test', now());
  if result->>'status' <> 'duplicate' then raise exception 'TEST FAILED: duplicate opt-out event was not idempotent'; end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  perform public.set_whatsapp_employee_consent(employee_b, org_b, true, 'Formulario web, folio 42');
  if exists (select 1 from public.whatsapp_phone_opt_outs where phone_key = '525512345678') then
    raise exception 'TEST FAILED: new opt-in did not clear phone block';
  end if;
  if (select whatsapp_opt_in_at is not null from public.employees where id = employee_a) then
    raise exception 'TEST FAILED: re-opt-in propagated to a different company employee record';
  end if;
  if (select whatsapp_opt_in_at is null from public.employees where id = employee_b) then
    raise exception 'TEST FAILED: new opt-in was not recorded';
  end if;

  update public.employees set phone = '+52 55 8765 4321' where id = employee_b;
  if (select whatsapp_opt_in_at is not null from public.employees where id = employee_b) then
    raise exception 'TEST FAILED: changing phone retained prior consent';
  end if;

  if has_table_privilege('authenticated', 'public.whatsapp_phone_opt_outs', 'SELECT')
     or has_table_privilege('authenticated', 'public.whatsapp_consent_events', 'SELECT') then
    raise exception 'TEST FAILED: authenticated users can read global consent records';
  end if;
end
$$;
