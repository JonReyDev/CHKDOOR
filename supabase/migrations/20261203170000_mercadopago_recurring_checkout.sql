begin;

-- New subscriptions use hosted Mercado Pago recurring checkout and the
-- current single-plan pricing. Existing SPEI records remain untouched.
create or replace function public.reserve_billing_checkout(target_org uuid, requested_plan text, requested_seats integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.billing_subscriptions; price numeric;
begin
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'El servicio está suspendido. Contacta a soporte.'; end if;
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 then raise exception 'Plan o cantidad inválidos'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a tus colaboradores activos'; end if;
 select * into s from public.billing_subscriptions where organization_id=target_org and status in ('creating','pending','authorized','paused') order by created_at desc limit 1;
 if found then return jsonb_build_object('created',false,'subscription',to_jsonb(s)); end if;
 if coalesce((public.billing_entitlement(target_org)->>'active')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'legacy')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'manual')::boolean,false) then raise exception 'Tu periodo pagado sigue vigente. Espera al vencimiento para contratar otro paquete.'; end if;
 price:=public.pricing_monthly_amount(requested_seats);
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount,payment_method)
 values(target_org,'empresa',requested_seats,price,'mercadopago') returning * into s;
 return jsonb_build_object('created',true,'subscription',to_jsonb(s));
end $$;
revoke all on function public.reserve_billing_checkout(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_billing_checkout(uuid,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
