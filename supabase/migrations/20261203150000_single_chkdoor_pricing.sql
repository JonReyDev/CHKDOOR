begin;

-- One monthly price for every feature set: ten people are included and each
-- additional seat costs MXN 29. All amounts include VAT.
create or replace function public.pricing_monthly_amount(employee_count integer)
returns numeric language sql immutable strict set search_path=pg_catalog,public as $$
  select 249::numeric + greatest(employee_count - 10, 0) * 29::numeric
$$;
revoke all on function public.pricing_monthly_amount(integer) from public,anon,authenticated;
grant execute on function public.pricing_monthly_amount(integer) to authenticated,service_role;

-- Requote uncompleted SPEI requests under the new public pricing and keep an
-- audit trail of each amount/plan changed by this pricing release.
with candidates as (
 select id,organization_id,plan_id,seats,monthly_amount
 from public.billing_spei_requests where status in ('pending','approved')
), updated as (
 update public.billing_spei_requests r
 set plan_id='empresa',monthly_amount=public.pricing_monthly_amount(c.seats)
 from candidates c where r.id=c.id
 returning r.id
)
insert into public.platform_audit(organization_id,action,reason,details)
select c.organization_id,'pricing_update','Solicitud SPEI ajustada conforme a la actualización tarifaria CHKDor.',
 jsonb_build_object('request_id',c.id,'previous_plan',c.plan_id,'previous_monthly_amount',c.monthly_amount,'plan','empresa','seats',c.seats,'new_monthly_amount',public.pricing_monthly_amount(c.seats),'vat_included',true)
from candidates c join updated u on u.id=c.id;

-- Keep existing plan IDs readable for history, while treating every paid
-- subscription as the same full-feature CHKDor plan going forward.
create or replace function public.billing_entitlement(target_org uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare account public.billing_accounts; result jsonb;
begin
 select * into account from public.billing_accounts where organization_id=target_org;
 if not found then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb; end if;
 if account.suspended_at is not null then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"suspended"}'::jsonb; end if;
 select jsonb_build_object('active',true,'premium',true,'legacy',false,'plan_id',s.plan_id,'seats',s.seats,'paid_until',p.period_end,'status','paid') into result
 from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id
 where s.organization_id=target_org and p.status='approved' and p.amount>=s.monthly_amount and p.period_start<=now() and p.period_end>now()
 order by p.period_end desc limit 1;
 if result is not null then return result; end if;
 select jsonb_build_object('active',true,'premium',true,'legacy',false,'manual',true,'plan_id',plan_id,'seats',seats,'paid_until',expires_at,'status','manual') into result
 from public.billing_manual_access where organization_id=target_org and expires_at>now();
 if result is not null then return result; end if;
 if account.legacy_exempt then return '{"active":true,"premium":true,"legacy":true,"seats":100000,"status":"legacy"}'::jsonb; end if;
 return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb;
end $$;

create or replace function public.reserve_billing_checkout(target_org uuid, requested_plan text, requested_seats integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.billing_subscriptions; price numeric;
begin
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'El servicio está suspendido. Contacta a soporte.'; end if;
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 then raise exception 'Plan o cantidad inválidos'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a tus colaboradores activos'; end if;
 select * into s from public.billing_subscriptions where organization_id=target_org and status in ('creating','pending','authorized','paused');
 if found then return jsonb_build_object('created',false,'subscription',to_jsonb(s)); end if;
 if coalesce((public.billing_entitlement(target_org)->>'active')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'legacy')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'manual')::boolean,false) then raise exception 'Tu periodo pagado sigue vigente. Espera al vencimiento para contratar otro paquete.'; end if;
 price:=public.pricing_monthly_amount(requested_seats);
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount) values(target_org,'empresa',requested_seats,price) returning * into s;
 return jsonb_build_object('created',true,'subscription',to_jsonb(s));
end $$;

create or replace function public.create_registration_spei_request()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.status='pending' and new.plan_id in ('basico','empresa') then
  insert into public.billing_spei_requests(organization_id,plan_id,seats,monthly_amount,requested_by,created_at)
  select new.organization_id,'empresa',new.employee_count,public.pricing_monthly_amount(new.employee_count),o.created_by,new.created_at
  from public.organizations o where o.id=new.organization_id;
 end if;
 return new;
end $$;

create or replace function public.request_spei_subscription(target_org uuid, requested_plan text, requested_seats integer)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare request_id uuid;
begin
 if not exists(select 1 from public.organization_members where organization_id=target_org and user_id=auth.uid() and role='owner') then raise insufficient_privilege using message='Solo el propietario puede solicitar la suscripción.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 then raise exception 'Plan o cantidad inválidos'; end if;
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'Contacta a administración para revisar el servicio suspendido.'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a los colaboradores activos.'; end if;
 if exists(select 1 from public.billing_spei_requests where organization_id=target_org and status in ('pending','approved')) then raise exception 'Ya hay una solicitud pendiente o autorizada.'; end if;
 insert into public.billing_spei_requests(organization_id,plan_id,seats,monthly_amount,requested_by)
 values(target_org,'empresa',requested_seats,public.pricing_monthly_amount(requested_seats),auth.uid()) returning id into request_id;
 return request_id;
end $$;

create or replace function public.platform_record_spei_payment(target_org uuid, requested_plan text, requested_seats integer, received_amount numeric, bank_reference text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public set timezone='UTC' as $$
declare contract_id uuid; reference text:=upper(trim(bank_reference)); price numeric; starts timestamptz; ends timestamptz; approved_request public.billing_spei_requests; access jsonb; payment_id text;
begin
 perform public.require_platform_admin();
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if not exists(select 1 from public.organizations where id=target_org) then raise exception 'Empresa no encontrada'; end if;
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 then raise exception 'Plan o cantidad inválidos'; end if;
 if reference is null or reference !~ '^[A-Z0-9-]{6,100}$' then raise exception 'Introduce la clave de rastreo SPEI (6 a 100 letras, números o guiones).'; end if;
 if exists(select 1 from public.billing_spei_receipts r where r.bank_reference=reference) then raise exception 'Esta transferencia ya fue registrada.'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a los colaboradores activos.'; end if;
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'Restaura el servicio antes de registrar el pago.'; end if;
 select * into approved_request from public.billing_spei_requests where organization_id=target_org and status='approved' and seats=requested_seats for update;
 if not found then raise exception 'Primero autoriza la solicitud de esta empresa, plan y cupo.'; end if;
 price:=public.pricing_monthly_amount(requested_seats);
 if received_amount is null or received_amount<>price then raise exception 'El importe debe coincidir con el total mensual del plan.'; end if;
 access:=public.billing_entitlement(target_org);
 if access->>'status'='paid' and (access->>'seats')::integer<>requested_seats then raise exception 'Espera al vencimiento para cambiar el cupo.'; end if;
 if exists(select 1 from public.billing_payments p join public.billing_subscriptions s on s.id=p.subscription_id where s.organization_id=target_org and p.status='approved' and p.period_end>now() and s.seats<>requested_seats) then raise exception 'Hay un periodo vigente o futuro con otro cupo.'; end if;
 select greatest(now(),coalesce(max(p.period_end),now())) into starts from public.billing_payments p join public.billing_subscriptions s on s.id=p.subscription_id where s.organization_id=target_org and p.status='approved' and p.amount>=s.monthly_amount;
 ends:=starts+interval '1 month';
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount,status,payment_method) values(target_org,'empresa',requested_seats,price,'cancelled','spei') returning id into contract_id;
 payment_id:='spei:'||contract_id::text;
 perform public.apply_billing_payment(payment_id,contract_id,'approved',received_amount,starts,ends,now());
 update public.billing_spei_requests set status='paid' where id=approved_request.id;
 insert into public.billing_spei_receipts values(payment_id,reference,auth.uid(),now());
 insert into public.platform_audit(organization_id,actor_id,action,reason,details) values(target_org,auth.uid(),'confirm_spei','Transferencia SPEI verificada en banco',jsonb_build_object('payment_id',payment_id,'bank_reference',reference,'amount',received_amount,'plan','empresa','seats',requested_seats,'period_start',starts,'period_end',ends));
 return jsonb_build_object('payment_id',payment_id,'period_start',starts,'period_end',ends);
end $$;

notify pgrst,'reload schema';
commit;
