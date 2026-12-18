-- Disposable fixtures, rolled back by the database test runner.
-- Support mode: only the platform admin, one company, audited, expiring.
do $$
declare root_user uuid:=gen_random_uuid(); owner_user uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid(); org_a uuid; org_b uuid; result jsonb; audit_count bigint;
begin
 insert into auth.users(id,email,email_confirmed_at) values(root_user,root_user||'@test.invalid',now()),(owner_user,owner_user||'@test.invalid',now()),(other_user,other_user||'@test.invalid',now());
 perform set_config('request.jwt.claim.sub',owner_user::text,true);
 select id into org_a from public.register_organization('Support company A','America/Mexico_City','empresa',2,'',owner_user||'@test.invalid','');
 perform set_config('request.jwt.claim.sub',other_user::text,true);
 select id into org_b from public.register_organization('Support company B','America/Mexico_City','basico',2,'',other_user||'@test.invalid','');
 perform public.bootstrap_platform_admin(root_user||'@test.invalid');

 -- A client can never open support, not even in their own company.
 perform set_config('request.jwt.claim.sub',owner_user::text,true);
 execute 'set local role authenticated';
 begin
  perform public.platform_start_support(org_a,'Trying to enter as support');
  raise exception 'TEST FAILED: client opened support';
 exception when insufficient_privilege then null; end;
 if public.platform_current_support() is not null then raise exception 'TEST FAILED: client has a support session'; end if;
 execute 'reset role';

 -- Platform admin without a session still sees zero companies.
 perform set_config('request.jwt.claim.sub',root_user::text,true);
 execute 'set local role authenticated';
 if (select count(*) from public.organizations)<>0 then raise exception 'TEST FAILED: platform role widened tenant access'; end if;
 if public.is_org_admin(org_a) then raise exception 'TEST FAILED: admin without support session'; end if;

 -- Reason is mandatory.
 begin
  perform public.platform_start_support(org_a,'no');
  raise exception 'TEST FAILED: support without reason';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;

 -- Enter company A: admin there, nothing in company B.
 result:=public.platform_start_support(org_a,'Fixing the client schedule');
 if result->>'organization_id'<>org_a::text then raise exception 'TEST FAILED: support opened the wrong company'; end if;
 if not public.is_org_admin(org_a) or not public.is_org_member(org_a) then raise exception 'TEST FAILED: support is not admin of A'; end if;
 if public.is_org_admin(org_b) or public.is_org_member(org_b) then raise exception 'TEST FAILED: support leaked into B'; end if;
 if (select count(*) from public.organizations)<>1 then raise exception 'TEST FAILED: support sees more than one company'; end if;
 if public.platform_current_support()->>'organization_name'<>'Support company A' then raise exception 'TEST FAILED: current support not visible'; end if;

 -- Support operates, but cannot change who belongs to the company.
 begin
  insert into public.organization_members(organization_id,user_id,role) values(org_a,root_user,'admin');
  raise exception 'TEST FAILED: support added a permanent member';
 exception when insufficient_privilege then null; end;

 -- Opening B closes A first; never two companies at once.
 perform public.platform_start_support(org_b,'Checking the other client');
 if public.is_org_admin(org_a) then raise exception 'TEST FAILED: previous support stayed open'; end if;
 if not public.is_org_admin(org_b) then raise exception 'TEST FAILED: support did not move to B'; end if;

 -- Exit: no company access left, entry and exit audited.
 if not public.platform_end_support() then raise exception 'TEST FAILED: nothing closed on exit'; end if;
 if public.is_org_admin(org_b) or (select count(*) from public.organizations)<>0 then raise exception 'TEST FAILED: access remained after exit'; end if;
 if public.platform_current_support() is not null then raise exception 'TEST FAILED: session remained after exit'; end if;
 execute 'reset role';
 select count(*) into audit_count from public.platform_audit where action in ('support_enter','support_exit');
 if audit_count<>4 then raise exception 'TEST FAILED: support audit incomplete (%)',audit_count; end if;

 -- An expired session grants nothing.
 perform set_config('request.jwt.claim.sub',root_user::text,true);
 execute 'set local role authenticated';
 perform public.platform_start_support(org_a,'Short support visit');
 execute 'reset role';
 update public.platform_support_sessions set expires_at=now()-interval '1 minute' where actor_id=root_user and ended_at is null;
 execute 'set local role authenticated';
 if public.is_org_admin(org_a) then raise exception 'TEST FAILED: expired support still grants access'; end if;
 if public.platform_current_support() is not null then raise exception 'TEST FAILED: expired session shown as current'; end if;
 perform public.platform_end_support();
 execute 'reset role';
 if exists(select 1 from public.platform_support_sessions where actor_id=root_user and ended_at is null) then raise exception 'TEST FAILED: open session left behind'; end if;
 if has_table_privilege('authenticated','public.platform_support_sessions','SELECT') then raise exception 'TEST FAILED: direct session reading'; end if;
end $$;
