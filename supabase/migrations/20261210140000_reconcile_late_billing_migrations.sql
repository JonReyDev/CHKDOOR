begin;

-- Restore the production pricing and contract rules after applying earlier
-- branch migrations to a database that already recorded later migrations.
create or replace function public.reserve_billing_checkout(target_org uuid, requested_plan text, requested_seats integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.billing_subscriptions; price numeric;
begin
 if auth.role() <> 'service_role' then raise insufficient_privilege using message='Solo el servicio de pagos puede reservar la suscripción.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'El servicio está suspendido. Contacta a soporte.'; end if;
 if requested_plan is distinct from 'empresa' or requested_seats is null or requested_seats not between 1 and 100000 then raise exception 'Plan o cantidad inválidos'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a tus colaboradores activos'; end if;
 select * into s from public.billing_subscriptions where organization_id=target_org and payment_method='mercadopago' and status in ('creating','pending','authorized','paused') order by created_at desc limit 1;
 if found then
  if s.seats<>requested_seats then raise exception 'Ya existe una autorización de Mercado Pago con otro cupo. Cancélala antes de cambiarlo.'; end if;
  return jsonb_build_object('created',false,'subscription',to_jsonb(s));
 end if;
 if exists(select 1 from public.billing_spei_requests where organization_id=target_org and status in ('pending','approved')) then raise exception 'Hay una solicitud SPEI abierta. Contacta a soporte antes de iniciar un cobro recurrente.'; end if;
 if coalesce((public.billing_entitlement(target_org)->>'active')::boolean,false)
   and not coalesce((public.billing_entitlement(target_org)->>'legacy')::boolean,false)
   and not coalesce((public.billing_entitlement(target_org)->>'manual')::boolean,false) then
  raise exception 'Tu periodo pagado sigue vigente. Espera al vencimiento para contratar otro paquete.';
 end if;
 price:=public.pricing_monthly_amount(requested_seats);
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount,payment_method)
 values(target_org,'empresa',requested_seats,price,'mercadopago') returning * into s;
 return jsonb_build_object('created',true,'subscription',to_jsonb(s));
end $$;
revoke all on function public.reserve_billing_checkout(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_billing_checkout(uuid,text,integer) to service_role;

create or replace function public.request_spei_subscription(target_org uuid, requested_plan text, requested_seats integer)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare request_id uuid; existing public.billing_spei_requests; current_access jsonb;
begin
 if not exists(select 1 from public.organization_members where organization_id=target_org and user_id=auth.uid() and role='owner') then
  raise insufficient_privilege using message='Solo el propietario puede solicitar la suscripción.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if requested_plan is distinct from 'empresa' or requested_seats is null or requested_seats not between 1 and 100000 then
  raise exception 'Plan o cantidad inválidos';
 end if;
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then
  raise exception 'Contacta a administración para revisar el servicio suspendido.';
 end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then
  raise exception 'El cupo debe cubrir a los colaboradores activos.';
 end if;
 if exists(select 1 from public.billing_subscriptions where organization_id=target_org and payment_method='mercadopago' and status in ('creating','pending','authorized','paused')) then
  raise exception 'Hay una autorización anterior de Mercado Pago. Cancélala con soporte antes de solicitar SPEI.';
 end if;
 current_access:=public.billing_entitlement(target_org);
 if current_access->>'status'='paid' and (current_access->>'seats')::integer<>requested_seats then
  raise exception 'El cupo solo puede cambiar al vencer el periodo pagado.';
 end if;
 select * into existing from public.billing_spei_requests
  where organization_id=target_org and status in ('pending','approved') for update;
 if found and existing.status='approved' then
  if existing.seats<>requested_seats then raise exception 'La solicitud ya fue autorizada. Contacta a soporte para cambiar el cupo.'; end if;
  return existing.id;
 end if;
 if found then
  update public.billing_spei_requests set plan_id='empresa',seats=requested_seats,
   monthly_amount=public.pricing_monthly_amount(requested_seats),requested_by=auth.uid()
   where id=existing.id returning id into request_id;
  insert into public.platform_audit(organization_id,actor_id,action,reason,details)
   values(target_org,auth.uid(),'update_spei_request','El propietario actualizó el cupo solicitado',
    jsonb_build_object('request_id',request_id,'seats',requested_seats,'monthly_amount',public.pricing_monthly_amount(requested_seats)));
  return request_id;
 end if;
 insert into public.billing_spei_requests(organization_id,plan_id,seats,monthly_amount,requested_by)
  values(target_org,'empresa',requested_seats,public.pricing_monthly_amount(requested_seats),auth.uid()) returning id into request_id;
 return request_id;
end $$;
revoke all on function public.request_spei_subscription(uuid,text,integer) from public,anon;
grant execute on function public.request_spei_subscription(uuid,text,integer) to authenticated;

notify pgrst,'reload schema';
commit;
