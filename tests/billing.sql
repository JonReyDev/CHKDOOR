-- Disposable local database only. Caller rolls back the entire suite.
do $$
declare owner_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); org uuid; emp uuid:=gen_random_uuid(); spei_request uuid; reservation jsonb; contract uuid; first_result jsonb;
begin
 insert into auth.users(id,email) values(owner_id,owner_id||'@test.invalid'),(outsider,outsider||'@test.invalid');
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 select id into org from public.register_organization('Billing test','America/Mexico_City','empresa',1,'',owner_id||'@test.invalid','');
 if (public.billing_entitlement(org)->>'active')::boolean then raise exception 'TEST FAILED: registration activated paid access'; end if;
 insert into public.employees(id,name,phone,organization_id) values(emp,'Seat one',emp::text,org);
 begin
  insert into public.employees(name,phone,organization_id) values('Seat two',gen_random_uuid()::text,org);
  raise exception 'TEST FAILED: unpaid setup exceeded requested seats';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 begin
  perform public.require_premium_billing_for_org(org);
  raise exception 'TEST FAILED: unpaid premium access';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 begin
  insert into public.clock_entries(organization_id,employee_id,type,source,provider_message_id,timestamp) values(org,emp,'in','whatsapp','unpaid-start',now());
  raise exception 'TEST FAILED: unpaid company started a shift';
 exception when sqlstate 'PBC01' then null; end;
 select id into spei_request from public.billing_spei_requests where organization_id=org and status='pending';
 begin
  perform public.reserve_billing_checkout(org,'empresa',1);
  raise exception 'TEST FAILED: Mercado Pago checkout overlapped with signup SPEI request';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 perform public.cancel_spei_subscription_request(org,spei_request);
 if (select status from public.billing_spei_requests where id=spei_request)<>'cancelled' then raise exception 'TEST FAILED: pending SPEI request not cancelled'; end if;
 reservation:=public.reserve_billing_checkout(org,'empresa',1); contract:=(reservation->'subscription'->>'id')::uuid;
 if not (reservation->>'created')::boolean or (reservation->'subscription'->>'monthly_amount')::numeric<>289 then raise exception 'TEST FAILED: server pricing'; end if;
 if public.pricing_monthly_amount(10)<>289 or public.pricing_monthly_amount(11)<>318 then raise exception 'TEST FAILED: included seats and additional-seat price'; end if;
 begin
  perform public.reserve_billing_checkout(org,'basico',1);
  raise exception 'TEST FAILED: legacy package was accepted for checkout';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 begin
  perform public.request_spei_subscription(org,'empresa',1);
  raise exception 'TEST FAILED: SPEI request overlapped with Mercado Pago';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 first_result:=public.reserve_billing_checkout(org,'empresa',1);
 if (first_result->>'created')::boolean or first_result->'subscription'->>'id'<>contract::text then raise exception 'TEST FAILED: duplicate checkout reservation'; end if;
 update public.billing_subscriptions set status='authorized',provider_id='provider-test' where id=contract;
 if (public.billing_entitlement(org)->>'active')::boolean then raise exception 'TEST FAILED: authorization without payment activated access'; end if;
 perform public.apply_billing_payment('payment-test',contract,'approved',289,now()-interval '1 day',now()+interval '29 days',now());
 begin
  perform public.apply_billing_payment('pending-payment-test',contract,'pending',289,now()-interval '1 day',now()+interval '29 days',now());
  raise exception 'TEST FAILED: pending payment was accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform public.apply_billing_payment('wrong-amount-payment-test',contract,'approved',450,now()-interval '1 day',now()+interval '29 days',now());
  raise exception 'TEST FAILED: mismatched payment amount was accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform public.apply_billing_payment('overlong-period-payment-test',contract,'approved',289,now()-interval '1 day',now()+interval '60 days',now());
  raise exception 'TEST FAILED: overlong payment period was accepted';
 exception when sqlstate '22023' then null;
 end;
 perform public.require_premium_billing_for_org(org);
 if (public.billing_entitlement(org)->>'seats')::integer<>1 then raise exception 'TEST FAILED: paid seat limit'; end if;
 update public.billing_subscriptions set status='cancelled' where id=contract;
 if not (public.billing_entitlement(org)->>'active')::boolean then raise exception 'TEST FAILED: cancellation erased paid time'; end if;
 perform public.apply_billing_payment('payment-test',contract,'charged_back',289,now()-interval '1 day',now()+interval '29 days',now()+interval '1 minute');
 perform public.apply_billing_payment('payment-test',contract,'approved',289,now()-interval '1 day',now()+interval '29 days',now()-interval '1 minute');
 if (public.billing_entitlement(org)->>'active')::boolean then raise exception 'TEST FAILED: stale payment restored chargeback'; end if;
 perform public.apply_billing_payment('expired-payment',contract,'approved',289,now()-interval '2 months',now()-interval '1 month',now());
 if (public.billing_entitlement(org)->>'active')::boolean then raise exception 'TEST FAILED: expired payment activated access'; end if;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 begin
  perform public.my_billing_entitlement(org);
  raise exception 'TEST FAILED: outsider entitlement access';
 exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
 if public.has_billing_premium(org) then raise exception 'TEST FAILED: outsider premium access'; end if;
 if has_table_privilege('authenticated','public.billing_payments','INSERT') or has_table_privilege('authenticated','public.billing_accounts','UPDATE') or has_function_privilege('authenticated','public.reserve_billing_checkout(uuid,text,integer)','EXECUTE') then raise exception 'TEST FAILED: client can mint entitlement'; end if;
 -- Legacy transition is permanent after the first verified payment.
 update public.billing_accounts set legacy_exempt=true where organization_id=org;
 perform public.apply_billing_payment('legacy-transition',contract,'approved',289,now()-interval '1 day',now()+interval '1 day',now());
 if (public.billing_entitlement(org)->>'legacy')::boolean then raise exception 'TEST FAILED: legacy bypass remained after payment'; end if;
end $$;
