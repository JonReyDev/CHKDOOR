-- Disposable fixtures, rolled back by the database test runner.
do $$
declare root_user uuid:=gen_random_uuid(); owner_user uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid(); unconfirmed uuid:=gen_random_uuid(); org_a uuid; org_b uuid; employee uuid:=gen_random_uuid(); result jsonb; audit_before bigint;
begin
 insert into auth.users(id,email,email_confirmed_at) values(root_user,root_user||'@test.invalid',now()),(owner_user,owner_user||'@test.invalid',now()),(other_user,other_user||'@test.invalid',now()),(unconfirmed,unconfirmed||'@test.invalid',null);
 perform set_config('request.jwt.claim.sub',owner_user::text,true);
 select id into org_a from public.register_organization('Platform company A','America/Mexico_City','empresa',2,'',owner_user||'@test.invalid','');
 insert into public.employees(id,name,phone,organization_id) values(employee,'Test worker',employee::text,org_a);
 perform set_config('request.jwt.claim.sub',other_user::text,true);
 select id into org_b from public.register_organization('Platform company B','America/Mexico_City','basico',2,'',other_user||'@test.invalid','');
 -- Editing signup metadata cannot mint the platform role.
 update auth.users set raw_user_meta_data='{"superadmin":true,"role":"platform_admin"}' where id=owner_user;
 perform set_config('request.jwt.claim.sub',owner_user::text,true);
 if public.is_platform_admin() then raise exception 'TEST FAILED: metadata escalation'; end if;
 execute 'set local role authenticated';
 if (select count(*) from public.organizations)<>1 then raise exception 'TEST FAILED: tenant isolation'; end if;
 begin
  perform public.platform_companies();
  raise exception 'TEST FAILED: company owner listed all tenants';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.platform_admins(user_id) values(owner_user);
  raise exception 'TEST FAILED: self promotion';
 exception when insufficient_privilege then null; end;
 begin
  perform public.bootstrap_platform_admin(owner_user||'@test.invalid');
  raise exception 'TEST FAILED: public bootstrap';
 exception when insufficient_privilege then null; end;
 execute 'reset role';
 begin
  perform public.bootstrap_platform_admin(unconfirmed||'@test.invalid');
  raise exception 'TEST FAILED: unconfirmed bootstrap';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 perform public.bootstrap_platform_admin(root_user||'@test.invalid');
 begin
  perform public.bootstrap_platform_admin(owner_user||'@test.invalid');
  raise exception 'TEST FAILED: second bootstrap changed platform owner';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',root_user::text,true);
 execute 'set local role authenticated';
 if not public.is_platform_admin() then raise exception 'TEST FAILED: root not recognized'; end if;
 result:=public.platform_companies();
 if (result->>'total')::integer<>2 then raise exception 'TEST FAILED: root cannot see all companies'; end if;
 if (result->'summary'->>'trialing')::integer<>2 then raise exception 'TEST FAILED: active trials missing from platform summary'; end if;
 if result->'companies'->0->'trial'->>'starts_at' is null or result->'companies'->0->'trial'->>'ends_at' is null then raise exception 'TEST FAILED: trial dates missing from company overview'; end if;
 if result->'companies'->0->'latest_subscription' is distinct from 'null'::jsonb then raise exception 'TEST FAILED: new company unexpectedly has a subscription'; end if;
 if (select count(*) from public.organizations)<>0 then raise exception 'TEST FAILED: platform role widened ordinary tenant access'; end if;
 perform public.platform_manage_company(org_a,'grant_access','Pilot approved for testing','empresa',2,now()+interval '7 days');
 result:=public.platform_company_detail(org_a);
 if result->'entitlement'->>'status'<>'manual' or jsonb_array_length(result->'payments')<>0 then raise exception 'TEST FAILED: manual access confused with payment'; end if;
 if jsonb_array_length(result->'audit')<>1 then raise exception 'TEST FAILED: missing grant audit'; end if;
 perform public.platform_manage_company(org_a,'suspend','Customer requested suspension');
 result:=public.platform_company_detail(org_a);
 if (result->'entitlement'->>'active')::boolean or result->'entitlement'->>'status'<>'suspended' then raise exception 'TEST FAILED: suspended service active'; end if;
 perform public.platform_manage_company(org_a,'restore','Customer requested restoration');
 perform public.platform_manage_company(org_a,'revoke_access','Pilot access completed');
 result:=public.platform_company_detail(org_a);
 if (result->'entitlement'->>'active')::boolean then raise exception 'TEST FAILED: revoked manual access remains active'; end if;
 if jsonb_array_length(result->'audit')<>4 then raise exception 'TEST FAILED: administration history incomplete'; end if;
 begin
  perform public.platform_manage_company(org_a,'grant_access','Invalid long grant','empresa',2,now()+interval '400 days');
  raise exception 'TEST FAILED: unbounded manual access';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 execute 'reset role';
 select count(*) into audit_before from public.platform_audit;
 perform set_config('request.jwt.claim.sub',owner_user::text,true);
 begin
  perform public.platform_manage_company(org_b,'grant_access','Unauthorized access attempt','empresa',2,now()+interval '7 days');
  raise exception 'TEST FAILED: tenant granted access to another company';
 exception when insufficient_privilege then null; end;
 if (select count(*) from public.platform_audit)<>audit_before then raise exception 'TEST FAILED: denied action changed audit'; end if;
 if has_table_privilege('authenticated','public.billing_manual_access','UPDATE') then raise exception 'TEST FAILED: direct grant editing'; end if;
end $$;
