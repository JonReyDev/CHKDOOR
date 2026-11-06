-- Existing customers retain their current access. New companies require a paid
-- entitlement for premium features. Clients cannot mint or edit entitlements.
create table public.billing_accounts (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  legacy_exempt boolean not null default false
);
insert into public.billing_accounts(organization_id,legacy_exempt) select id,true from public.organizations;
create table public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_id text not null check(plan_id in ('basico','empresa','corporativo')),
  seats integer not null check(seats between 1 and 100000),
  monthly_amount numeric(12,2) not null check(monthly_amount>0),
  provider_id text unique,
  status text not null default 'creating' check(status in ('creating','pending','authorized','paused','cancelled','failed')),
  checkout_url text,
  provider_updated_at timestamptz,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  check(plan_id<>'basico' or seats<=25)
);
create unique index billing_one_open_subscription on public.billing_subscriptions(organization_id)
  where status in ('creating','pending','authorized','paused');
create table public.billing_payments (
  provider_payment_id text primary key,
  subscription_id uuid not null references public.billing_subscriptions(id) on delete cascade,
  status text not null,
  amount numeric(12,2) not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  provider_updated_at timestamptz not null,
  check(period_end>period_start)
);
create index billing_payments_subscription on public.billing_payments(subscription_id,period_end);
alter table public.billing_accounts enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_payments enable row level security;
revoke all on public.billing_accounts,public.billing_subscriptions,public.billing_payments from anon,authenticated;
grant select on public.billing_accounts,public.billing_subscriptions to authenticated;
create policy billing_account_read on public.billing_accounts for select to authenticated using(public.is_org_admin(organization_id));
create policy billing_subscription_read on public.billing_subscriptions for select to authenticated using(public.is_org_admin(organization_id));

create function public.initialize_billing_account() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin insert into public.billing_accounts(organization_id) values(new.id); return new; end $$;
create trigger initialize_billing_account after insert on public.organizations for each row execute function public.initialize_billing_account();

-- No provider state or redirect parameter is sufficient: an approved payment
-- covering the current date is required. Cancellation preserves paid time.
create function public.billing_entitlement(target_org uuid) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select case when a.legacy_exempt then jsonb_build_object('active',true,'premium',true,'legacy',true,'seats',100000)
 else coalesce((select jsonb_build_object('active',true,'premium',s.plan_id in ('empresa','corporativo'),'legacy',false,'plan_id',s.plan_id,'seats',s.seats,'paid_until',p.period_end)
 from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id
 where s.organization_id=target_org and p.status='approved' and p.amount>=s.monthly_amount
 and p.period_start<=now() and p.period_end>now() order by p.period_end desc limit 1),
 jsonb_build_object('active',false,'premium',false,'legacy',false,'seats',0)) end
 from public.billing_accounts a where a.organization_id=target_org
$$;
create function public.my_billing_entitlement(target_org uuid) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not public.is_org_member(target_org) then raise exception 'Acceso no autorizado'; end if;
 return coalesce(public.billing_entitlement(target_org),'{"active":false,"premium":false,"seats":0}'::jsonb);
end $$;
create function public.require_premium_billing() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce((public.billing_entitlement(new.organization_id)->>'premium')::boolean,false) then
   raise exception 'Esta función requiere un paquete Empresa vigente.';
 end if;
 return new;
end $$;
create trigger billing_overtime before insert or update on public.overtime_approvals for each row execute function public.require_premium_billing();
create trigger billing_journey_reviews before insert or update on public.journey_reviews for each row execute function public.require_premium_billing();
-- Incidents continue to be computed on the server, but only paid premium
-- customers can create or change them through authenticated client routes.
create function public.guard_incident_billing() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is not null then perform public.require_premium_billing_for_org(new.organization_id); end if;
 return new;
end $$;
create function public.require_premium_billing_for_org(target_org uuid) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce((public.billing_entitlement(target_org)->>'premium')::boolean,false) then raise exception 'Esta función requiere un paquete Empresa vigente.'; end if;
end $$;
create trigger billing_incidents before insert or update on public.attendance_incidents for each row execute function public.guard_incident_billing();

create function public.enforce_billing_seats() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare entitlement jsonb; seat_limit integer;
begin
 if not new.active or new.organization_id is null then return new; end if;
 if tg_op='UPDATE' and old.active and old.organization_id is not distinct from new.organization_id then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,7));
 entitlement:=public.billing_entitlement(new.organization_id);
 if coalesce((entitlement->>'legacy')::boolean,false) then return new; end if;
 if coalesce((entitlement->>'active')::boolean,false) then seat_limit:=(entitlement->>'seats')::integer;
 else
   -- Setup is allowed before the first payment, within the requested package.
   select least(employee_count,case when plan_id='basico' then 25 else 100000 end) into seat_limit
   from public.organization_registrations where organization_id=new.organization_id;
 end if;
 if seat_limit is null or (select count(*) from public.employees where organization_id=new.organization_id and active and id<>new.id)>=seat_limit then
   raise exception 'Alcanzaste los colaboradores contratados. Ajusta tu paquete antes de agregar más.';
 end if;
 return new;
end $$;
create trigger billing_seats before insert or update on public.employees for each row execute function public.enforce_billing_seats();

-- Reserve once under a company lock. Ambiguous provider outcomes stay creating
-- and must be recovered by external_reference, never blindly recreated.
create function public.reserve_billing_checkout(target_org uuid, requested_plan text, requested_seats integer) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.billing_subscriptions; price integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if requested_plan not in ('basico','empresa') or requested_plan is null or requested_seats is null or requested_seats not between 1 and 100000 or (requested_plan='basico' and requested_seats>25) then raise exception 'Paquete o cantidad inválidos'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El paquete debe cubrir a tus colaboradores activos'; end if;
 select * into s from public.billing_subscriptions where organization_id=target_org and status in ('creating','pending','authorized','paused');
 if found then return jsonb_build_object('created',false,'subscription',to_jsonb(s)); end if;
 if coalesce((public.billing_entitlement(target_org)->>'active')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'legacy')::boolean,false) then raise exception 'Tu periodo pagado sigue vigente. Espera al vencimiento para contratar otro paquete.'; end if;
 price:=case requested_plan when 'basico' then 29 else 45 end;
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount) values(target_org,requested_plan,requested_seats,price*requested_seats) returning * into s;
 return jsonb_build_object('created',true,'subscription',to_jsonb(s));
end $$;

-- Out-of-order webhook deliveries cannot overwrite newer provider facts.
create function public.apply_billing_payment(payment_id text, contract_id uuid, payment_status text, payment_amount numeric, starts_at timestamptz, ends_at timestamptz, modified_at timestamptz) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(contract_id::text,8));
 insert into public.billing_payments values(payment_id,contract_id,payment_status,payment_amount,starts_at,ends_at,modified_at)
 on conflict(provider_payment_id) do update set status=excluded.status,amount=excluded.amount,period_start=excluded.period_start,period_end=excluded.period_end,provider_updated_at=excluded.provider_updated_at
 where public.billing_payments.subscription_id=excluded.subscription_id and public.billing_payments.provider_updated_at<=excluded.provider_updated_at;
 if exists(select 1 from public.billing_payments p join public.billing_subscriptions s on s.id=p.subscription_id where p.provider_payment_id=payment_id and p.status='approved' and p.amount>=s.monthly_amount) then
   update public.billing_accounts set legacy_exempt=false where organization_id=(select organization_id from public.billing_subscriptions where id=contract_id);
 end if;
end $$;
revoke all on function public.initialize_billing_account(),public.billing_entitlement(uuid),public.require_premium_billing(),public.guard_incident_billing(),public.require_premium_billing_for_org(uuid),public.enforce_billing_seats(),public.reserve_billing_checkout(uuid,text,integer),public.apply_billing_payment(text,uuid,text,numeric,timestamptz,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.billing_entitlement(uuid),public.reserve_billing_checkout(uuid,text,integer),public.apply_billing_payment(text,uuid,text,numeric,timestamptz,timestamptz,timestamptz) to service_role;
revoke all on function public.my_billing_entitlement(uuid) from public,anon;
grant execute on function public.my_billing_entitlement(uuid) to authenticated;

-- Billing account metadata alone does not prevent deleting an empty company.
create or replace function public.manage_organization(p_id uuid, p_action text, p_name text)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare company public.organizations; relation record; occupied boolean;
begin
  select * into company from public.organizations where id=p_id for update;
  if not found or auth.uid() is null or company.created_by <> auth.uid() then
    raise exception 'Solo el propietario puede administrar el archivo o eliminar esta empresa.';
  end if;
  if p_name is distinct from company.name then raise exception 'Escribe el nombre exacto de la empresa para confirmar.'; end if;
  if p_action='archive' then
    update public.organizations set archived_at=now(),updated_at=now() where id=p_id;
  elsif p_action='restore' then
    update public.organizations set archived_at=null,updated_at=now() where id=p_id;
  elsif p_action='delete' then
    -- Include all company-scoped tables, even those with cascading foreign keys.
    for relation in select c.table_name from information_schema.columns c
      join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name
      where c.table_schema='public' and c.column_name='organization_id' and t.table_type='BASE TABLE'
      and c.table_name not in ('organization_members','organization_registrations','work_schedules','schedule_versions','billing_accounts')
    loop
      execute format('select exists(select 1 from public.%I where organization_id=$1)',relation.table_name) into occupied using p_id;
      if occupied then raise exception 'Esta empresa tiene empleados o historial. Archívala para conservar sus datos.'; end if;
    end loop;
    delete from public.organizations where id=p_id;
  else raise exception 'Acción de empresa no válida.';
  end if;
end $$;


create function public.has_billing_premium(target_org uuid) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select (public.is_org_member(target_org) or exists(select 1 from public.worker_accounts where organization_id=target_org and user_id=auth.uid()))
 and coalesce((public.billing_entitlement(target_org)->>'premium')::boolean,false)
$$;
revoke all on function public.has_billing_premium(uuid) from public,anon;
grant execute on function public.has_billing_premium(uuid) to authenticated;
create policy billing_incident_access on public.attendance_incidents as restrictive for all to authenticated
 using(public.has_billing_premium(organization_id)) with check(public.has_billing_premium(organization_id));
create policy billing_overtime_access on public.overtime_approvals as restrictive for all to authenticated
 using(public.has_billing_premium(organization_id)) with check(public.has_billing_premium(organization_id));
create policy billing_review_access on public.journey_reviews as restrictive for all to authenticated
 using(public.has_billing_premium(organization_id)) with check(public.has_billing_premium(organization_id));

-- Retain historical access and allow workers to finish an already-open shift.
-- New non-demo starts require a verified paid period, including the Basic plan.
create function public.guard_clock_billing() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.organization_id is not null and new.type='in' and not new.is_demo and new.correction_of_entry_id is null
 and not coalesce((public.billing_entitlement(new.organization_id)->>'active')::boolean,false) then
   raise exception using errcode='PBC01',message='La empresa necesita una suscripción vigente para iniciar jornadas.';
 end if;
 return new;
end $$;
create trigger billing_clock before insert on public.clock_entries for each row execute function public.guard_clock_billing();
revoke all on function public.guard_clock_billing() from public,anon,authenticated;
