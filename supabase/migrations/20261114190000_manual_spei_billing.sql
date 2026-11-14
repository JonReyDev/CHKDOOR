begin;
alter table public.billing_subscriptions add column payment_method text not null default 'mercadopago' check(payment_method in ('mercadopago','spei'));
create table public.billing_spei_requests (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 plan_id text not null check(plan_id in ('basico','empresa')),
 seats integer not null check(seats between 1 and 100000),
 monthly_amount numeric(12,2) not null check(monthly_amount>0),
 status text not null default 'pending' check(status in ('pending','approved','paid','rejected')),
 requested_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 review_note text not null default '',
 check(plan_id<>'basico' or seats<=25)
);
create unique index spei_one_open_request on public.billing_spei_requests(organization_id) where status in ('pending','approved');
alter table public.billing_spei_requests enable row level security;
revoke all on public.billing_spei_requests from public,anon,authenticated;
grant select on public.billing_spei_requests to authenticated;
create policy spei_request_read on public.billing_spei_requests for select to authenticated using(public.is_platform_admin() or public.is_org_admin(organization_id));
create function public.request_spei_subscription(target_org uuid, requested_plan text, requested_seats integer) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare request_id uuid;
begin
 if not exists(select 1 from public.organization_members where organization_id=target_org and user_id=auth.uid() and role='owner') then raise insufficient_privilege using message='Solo el propietario puede solicitar la suscripción.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 or (requested_plan='basico' and requested_seats>25) then raise exception 'Paquete o cantidad inválidos'; end if;
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'Contacta a administración para revisar el servicio suspendido.'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a los colaboradores activos.'; end if;
 if exists(select 1 from public.billing_spei_requests where organization_id=target_org and status in ('pending','approved')) then raise exception 'Ya hay una solicitud pendiente o autorizada.'; end if;
 insert into public.billing_spei_requests(organization_id,plan_id,seats,monthly_amount,requested_by) values(target_org,requested_plan,requested_seats,(case requested_plan when 'basico' then 29 else 45 end)*requested_seats,auth.uid()) returning id into request_id;
 return request_id;
end $$;
create function public.platform_review_spei_request(request_id uuid, approve boolean, note text default '') returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare item public.billing_spei_requests;
begin
 perform public.require_platform_admin();
 if approve is null or length(coalesce(note,''))>1000 then raise exception 'Revisión inválida'; end if;
 select * into item from public.billing_spei_requests where id=request_id for update;
 if not found or item.status<>'pending' then raise exception 'La solicitud ya fue revisada o no existe.'; end if;
 if approve and not exists(select 1 from public.billing_spei_settings) then raise exception 'Configura los datos SPEI antes de autorizar la solicitud.'; end if;
 update public.billing_spei_requests set status=case when approve then 'approved' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now(),review_note=coalesce(trim(note),'') where id=request_id;
 insert into public.platform_audit(organization_id,actor_id,action,reason,details) values(item.organization_id,auth.uid(),case when approve then 'approve_spei_request' else 'reject_spei_request' end,case when approve then 'Suscripción autorizada; datos SPEI disponibles para la empresa' else 'Solicitud de suscripción rechazada' end,jsonb_build_object('request_id',request_id,'note',note));
end $$;
create function public.platform_spei_requests() returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 perform public.require_platform_admin();
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at) from (select r.*,o.name as company_name from public.billing_spei_requests r join public.organizations o on o.id=r.organization_id where r.status in ('pending','approved') order by r.created_at limit 100) q),'[]'::jsonb);
end $$;
create table public.billing_spei_settings (
 id boolean primary key default true check(id),
 bank text not null check(length(trim(bank)) between 2 and 100),
 beneficiary text not null check(length(trim(beneficiary)) between 2 and 160),
 clabe text not null check(clabe ~ '^[0-9]{18}$'),
 instructions text not null default '' check(length(instructions)<=1000),
 updated_at timestamptz not null default now()
);
alter table public.billing_spei_settings enable row level security;
revoke all on public.billing_spei_settings from public,anon,authenticated;
grant select,insert,update on public.billing_spei_settings to authenticated;
create policy spei_settings_read on public.billing_spei_settings for select to authenticated using (public.is_platform_admin() or exists(select 1 from public.billing_spei_requests r where r.status='approved' and public.is_org_admin(r.organization_id)));
create policy spei_settings_insert on public.billing_spei_settings for insert to authenticated with check(public.is_platform_admin());
create policy spei_settings_update on public.billing_spei_settings for update to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create table public.billing_spei_receipts (
 payment_id text primary key references public.billing_payments(provider_payment_id),
 bank_reference text not null unique,
 confirmed_by uuid not null references auth.users(id),
 confirmed_at timestamptz not null default now()
);
alter table public.billing_spei_receipts enable row level security;
revoke all on public.billing_spei_receipts from public,anon,authenticated;
grant select on public.billing_spei_receipts to authenticated;
create policy spei_receipts_read on public.billing_spei_receipts for select to authenticated using(public.is_platform_admin());

create function public.platform_record_spei_payment(target_org uuid, requested_plan text, requested_seats integer, received_amount numeric, bank_reference text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public set timezone='UTC' as $$
declare contract_id uuid; reference text:=upper(trim(bank_reference)); price numeric; starts timestamptz; ends timestamptz; approved_request public.billing_spei_requests; access jsonb; payment_id text;
begin
 perform public.require_platform_admin();
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if not exists(select 1 from public.organizations where id=target_org) then raise exception 'Empresa no encontrada'; end if;
 if requested_plan is null or requested_plan not in ('basico','empresa') or requested_seats is null or requested_seats not between 1 and 100000 or (requested_plan='basico' and requested_seats>25) then raise exception 'Paquete o cantidad inválidos'; end if;
 if reference is null or reference !~ '^[A-Z0-9-]{6,100}$' then raise exception 'Introduce la clave de rastreo SPEI (6 a 100 letras, números o guiones).'; end if;
 if exists(select 1 from public.billing_spei_receipts r where r.bank_reference=reference) then raise exception 'Esta transferencia ya fue registrada.'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a los colaboradores activos.'; end if;
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'Restaura el servicio antes de registrar el pago.'; end if;
 select * into approved_request from public.billing_spei_requests where organization_id=target_org and status='approved' and plan_id=requested_plan and seats=requested_seats for update;
 if not found then raise exception 'Primero autoriza la solicitud de esta empresa, paquete y cupo.'; end if;
 price:=(case requested_plan when 'basico' then 29 else 45 end)*requested_seats;
 if received_amount is null or received_amount<>price then raise exception 'El importe debe coincidir con el total mensual del paquete.'; end if;
 access:=public.billing_entitlement(target_org);
 if access->>'status'='paid' and (access->>'plan_id'<>requested_plan or (access->>'seats')::integer<>requested_seats) then raise exception 'Espera al vencimiento para cambiar el paquete o el cupo.'; end if;
 if exists(select 1 from public.billing_payments p join public.billing_subscriptions s on s.id=p.subscription_id where s.organization_id=target_org and p.status='approved' and p.period_end>now() and (s.plan_id<>requested_plan or s.seats<>requested_seats)) then raise exception 'Hay un periodo vigente o futuro con otro paquete o cupo.'; end if;
 select greatest(now(),coalesce(max(p.period_end),now())) into starts from public.billing_payments p join public.billing_subscriptions s on s.id=p.subscription_id where s.organization_id=target_org and p.status='approved' and p.amount>=s.monthly_amount;
 ends:=starts+interval '1 month';
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount,status,payment_method) values(target_org,requested_plan,requested_seats,price,'cancelled','spei') returning id into contract_id;
 payment_id:='spei:'||contract_id::text;
 perform public.apply_billing_payment(payment_id,contract_id,'approved',received_amount,starts,ends,now());
 update public.billing_spei_requests set status='paid' where id=approved_request.id;
 insert into public.billing_spei_receipts values(payment_id,reference,auth.uid(),now());
 insert into public.platform_audit(organization_id,actor_id,action,reason,details) values(target_org,auth.uid(),'confirm_spei','Transferencia SPEI verificada en banco',jsonb_build_object('payment_id',payment_id,'bank_reference',reference,'amount',received_amount,'plan',requested_plan,'seats',requested_seats,'period_start',starts,'period_end',ends));
 return jsonb_build_object('payment_id',payment_id,'period_start',starts,'period_end',ends);
end $$;
revoke all on function public.platform_record_spei_payment(uuid,text,integer,numeric,text) from public,anon,authenticated;
grant execute on function public.platform_record_spei_payment(uuid,text,integer,numeric,text) to authenticated;
revoke all on function public.request_spei_subscription(uuid,text,integer),public.platform_review_spei_request(uuid,boolean,text),public.platform_spei_requests() from public,anon,authenticated;
grant execute on function public.request_spei_subscription(uuid,text,integer),public.platform_review_spei_request(uuid,boolean,text),public.platform_spei_requests() to authenticated;
notify pgrst,'reload schema';
commit;
