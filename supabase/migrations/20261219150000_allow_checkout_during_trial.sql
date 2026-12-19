begin;

-- Permitir contratar durante la prueba gratis activa.
-- Antes, reserve_billing_checkout bloqueaba cualquier entitlement activo,
-- incluido el trial, con "Tu periodo pagado sigue vigente".
-- Ahora solo bloquea un periodo pagado real vigente (status 'paid');
-- legacy y manual conservan su exención anterior.
-- billing_entitlement da precedencia al periodo pagado sobre el trial,
-- así que una empresa con pago vigente sigue bloqueada aunque tenga
-- una fila de prueba. El mes pagado corre desde la aprobación del pago
-- (apply_billing_payment recibe starts_at = fecha de aprobación);
-- los días de prueba restantes no se suman al final.
create or replace function public.reserve_billing_checkout(target_org uuid, requested_plan text, requested_seats integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.billing_subscriptions; price numeric; current_access jsonb;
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
 current_access:=public.billing_entitlement(target_org);
 if coalesce((current_access->>'active')::boolean,false)
   and coalesce(current_access->>'status','') <> 'trial'
   and not coalesce((current_access->>'legacy')::boolean,false)
   and not coalesce((current_access->>'manual')::boolean,false) then
  raise exception 'Tu periodo pagado sigue vigente. Espera al vencimiento para contratar otro paquete.';
 end if;
 price:=public.pricing_monthly_amount(requested_seats);
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount,payment_method)
 values(target_org,'empresa',requested_seats,price,'mercadopago') returning * into s;
 return jsonb_build_object('created',true,'subscription',to_jsonb(s));
end $$;
revoke all on function public.reserve_billing_checkout(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_billing_checkout(uuid,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
