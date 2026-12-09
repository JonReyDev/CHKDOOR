do $$
declare owner_id uuid:=gen_random_uuid(); org_a uuid; org_b uuid; emp_a uuid:=gen_random_uuid(); emp_b uuid:=gen_random_uuid(); code_a text; code_b text; result jsonb;
begin
 insert into auth.users(id,email,email_confirmed_at) values(owner_id,owner_id||'@test.invalid',now());
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 select id into org_a from public.register_organization('Phone company A','America/Mexico_City','empresa',5,'',owner_id||'@test.invalid','');
 select id into org_b from public.register_organization('Phone company B','America/Mexico_City','empresa',5,'',owner_id||'@test.invalid','');
 insert into public.employees(id,name,phone,organization_id) values(emp_a,'Shared A','+52 55 1234 5678',org_a),(emp_b,'Shared B','5215512345678',org_b);
 if (select count(*) from public.employees where phone_key='525512345678')<>2 then raise exception 'TEST FAILED: cross-company phone rejected or normalization mismatch'; end if;
 insert into public.employees(name,phone,organization_id) values('Mexican collision case','4155550123',org_a),('US collision case','+1 415 555 0123',org_a);
 if (select count(distinct phone_key) from public.employees where name in ('Mexican collision case','US collision case'))<>2 then raise exception 'TEST FAILED: US phone collided with Mexican phone'; end if;
 begin
  insert into public.employees(name,phone,organization_id) values('Duplicate in A','5512345678',org_a);
  raise exception 'TEST FAILED: normalized duplicate in company allowed';
 exception when unique_violation then null; end;
 result:=public.resolve_whatsapp_employee('525512345678');
 if result->>'status'<>'choose_company' or (result->>'total')::integer<>2 then raise exception 'TEST FAILED: ambiguous phone selected a company'; end if;
 select whatsapp_code into code_a from public.organizations where id=org_a;
 select whatsapp_code into code_b from public.organizations where id=org_b;
 result:=public.resolve_whatsapp_employee('5512345678',code_b);
 if result->'employee'->>'id'<>emp_b::text or result->'employee'->>'organization_id'<>org_b::text then raise exception 'TEST FAILED: explicit company routed incorrectly'; end if;
 result:=public.resolve_whatsapp_employee('525599999999',code_a);
 if result->>'status'='found' then raise exception 'TEST FAILED: code granted access to another phone'; end if;
 result:=public.resolve_whatsapp_employee('525512345678','00000000');
 if result->>'status'='found' then raise exception 'TEST FAILED: unknown code routed to a default company'; end if;
 update public.employees set active=false where id=emp_a;
 result:=public.resolve_whatsapp_employee('525512345678');
 if result->'employee'->>'id'<>emp_b::text then raise exception 'TEST FAILED: inactive membership blocked the active company'; end if;
 begin
  insert into public.employees(name,phone,organization_id) values('Inactive duplicate','525512345678',org_a);
  raise exception 'TEST FAILED: same company duplicated an inactive employee';
 exception when unique_violation then null; end;
 begin
  update public.organizations set whatsapp_code='00000000' where id=org_a;
  raise exception 'TEST FAILED: company routing code changed';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 if has_function_privilege('authenticated','public.resolve_whatsapp_employee(text,text)','execute') then raise exception 'TEST FAILED: tenant can enumerate companies by arbitrary phone'; end if;
 -- The generated key must work for normal authenticated writes, too.
 execute 'set local role authenticated';
 insert into public.employees(name,phone,organization_id) values('Auth insert','525500000002',org_a);
 begin
  insert into public.employees(name,phone,organization_id) values('Auth duplicate','5215500000002',org_a);
  raise exception 'TEST FAILED: authenticated duplicate';
 exception when unique_violation then null; end;
 execute 'reset role';
end $$;
