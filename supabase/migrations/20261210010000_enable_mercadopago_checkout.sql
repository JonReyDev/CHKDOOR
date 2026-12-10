begin;

alter table public.billing_spei_requests drop constraint billing_spei_requests_status_check;
alter table public.billing_spei_requests add constraint billing_spei_requests_status_check
 check(status in ('pending','approved','paid','rejected','cancelled'));

create function public.cancel_spei_subscription_request(target_org uuid, request_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare item public.billing_spei_requests;
begin
 if not exists(select 1 from public.organization_members where organization_id=target_org and user_id=auth.uid() and role='owner') then
  raise insufficient_privilege using message='Solo el propietario puede cancelar la solicitud.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 select * into item from public.billing_spei_requests where id=request_id and organization_id=target_org for update;
 if not found or item.status<>'pending' then raise exception 'Solo puedes cancelar una solicitud SPEI pendiente.'; end if;
 update public.billing_spei_requests set status='cancelled',reviewed_by=auth.uid(),reviewed_at=now(),
  review_note='Solicitud cancelada por el propietario para elegir otro método de pago.'
 where id=request_id;
 insert into public.platform_audit(organization_id,actor_id,action,reason,details)
 values(target_org,auth.uid(),'cancel_spei_request','El propietario canceló una solicitud SPEI pendiente',jsonb_build_object('request_id',request_id));
end $$;

revoke all on function public.cancel_spei_subscription_request(uuid,uuid) from public,anon;
grant execute on function public.cancel_spei_subscription_request(uuid,uuid) to authenticated;

create or replace function public.reserve_billing_checkout(target_org uuid, requested_plan text, requested_seats integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.billing_subscriptions; price integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 or (requested_plan='basico' and requested_seats>25) then raise exception 'Paquete o cantidad inválidos'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El paquete debe cubrir a tus colaboradores activos'; end if;
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'Contacta a administración para revisar el servicio suspendido.'; end if;
 if exists(select 1 from public.billing_spei_requests where organization_id=target_org and status in ('pending','approved')) then raise exception 'Termina o cancela primero la solicitud SPEI pendiente.'; end if;
 select * into s from public.billing_subscriptions where organization_id=target_org and payment_method='mercadopago' and status in ('creating','pending','authorized','paused');
 if found then return jsonb_build_object('created',false,'subscription',to_jsonb(s)); end if;
 if coalesce((public.billing_entitlement(target_org)->>'active')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'legacy')::boolean,false) then raise exception 'Tu periodo pagado sigue vigente. Espera al vencimiento para contratar otro paquete.'; end if;
 price:=case requested_plan when 'basico' then 29 else 45 end;
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount,payment_method)
 values(target_org,requested_plan,requested_seats,price*requested_seats,'mercadopago') returning * into s;
 return jsonb_build_object('created',true,'subscription',to_jsonb(s));
end $$;

create or replace function public.request_spei_subscription(target_org uuid, requested_plan text, requested_seats integer)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare request_id uuid;
begin
 if not exists(select 1 from public.organization_members where organization_id=target_org and user_id=auth.uid() and role='owner') then raise insufficient_privilege using message='Solo el propietario puede solicitar la suscripción.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 or (requested_plan='basico' and requested_seats>25) then raise exception 'Paquete o cantidad inválidos'; end if;
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'Contacta a administración para revisar el servicio suspendido.'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a los colaboradores activos.'; end if;
 if exists(select 1 from public.billing_subscriptions where organization_id=target_org and payment_method='mercadopago' and status in ('creating','pending','authorized','paused')) then raise exception 'Cancela primero la renovación de Mercado Pago antes de solicitar pago SPEI.'; end if;
 if exists(select 1 from public.billing_spei_requests where organization_id=target_org and status in ('pending','approved')) then raise exception 'Ya hay una solicitud pendiente o autorizada.'; end if;
 insert into public.billing_spei_requests(organization_id,plan_id,seats,monthly_amount,requested_by)
 values(target_org,requested_plan,requested_seats,(case requested_plan when 'basico' then 29 else 45 end)*requested_seats,auth.uid())
 returning id into request_id;
 return request_id;
end $$;

notify pgrst,'reload schema';
commit;
