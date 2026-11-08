-- Platform administration is separate from company membership. No client can
-- assign this role or use user-editable auth metadata to obtain it.
create table public.platform_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table public.platform_audit (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid references public.organizations(id) on delete set null,
 actor_id uuid references auth.users(id) on delete set null,
 action text not null,
 reason text not null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index platform_audit_org_date on public.platform_audit(organization_id,created_at desc);
create table public.billing_manual_access (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 plan_id text not null check(plan_id in ('basico','empresa','corporativo')),
 seats integer not null check(seats between 1 and 100000),
 expires_at timestamptz not null,
 granted_by uuid not null references auth.users(id),
 reason text not null,
 check(plan_id<>'basico' or seats<=25)
);
alter table public.billing_accounts add column suspended_at timestamptz;
alter table public.platform_admins enable row level security;
alter table public.platform_audit enable row level security;
alter table public.billing_manual_access enable row level security;
revoke all on public.platform_admins,public.platform_audit,public.billing_manual_access from public,anon,authenticated;

create function public.is_platform_admin() returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.platform_admins where user_id=auth.uid())
$$;
create function public.require_platform_admin() returns void language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not public.is_platform_admin() then raise exception using errcode='42501',message='Acceso exclusivo del administrador de la plataforma.'; end if;
end $$;
create function public.bootstrap_platform_admin(target_email text) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare target uuid; matches integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('platform-admin-bootstrap',0));
 select count(*),(array_agg(id))[1] into matches,target from auth.users where lower(email)=lower(trim(target_email)) and email_confirmed_at is not null;
 if matches<>1 then raise exception 'Se requiere una cuenta registrada con correo confirmado y coincidencia única.'; end if;
 if exists(select 1 from public.platform_admins where user_id=target) then return target; end if;
 if exists(select 1 from public.platform_admins) then raise exception 'La plataforma ya tiene administrador. Usa el proceso administrativo de recuperación para cambiarlo.'; end if;
 insert into public.platform_admins(user_id) values(target);
 insert into public.platform_audit(actor_id,action,reason,details) values(target,'bootstrap','Alta inicial mediante credencial de servidor',jsonb_build_object('user_id',target));
 return target;
end $$;

-- Manual access is an explicit grant, never an invented payment. Suspension
-- stops new starts/premium actions; historical reads and open-shift exits remain.
create or replace function public.billing_entitlement(target_org uuid) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare account public.billing_accounts; result jsonb;
begin
 select * into account from public.billing_accounts where organization_id=target_org;
 if not found then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb; end if;
 if account.suspended_at is not null then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"suspended"}'::jsonb; end if;
 select jsonb_build_object('active',true,'premium',s.plan_id in ('empresa','corporativo'),'legacy',false,'plan_id',s.plan_id,'seats',s.seats,'paid_until',p.period_end,'status','paid') into result
 from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id
 where s.organization_id=target_org and p.status='approved' and p.amount>=s.monthly_amount and p.period_start<=now() and p.period_end>now()
 order by p.period_end desc limit 1;
 if result is not null then return result; end if;
 select jsonb_build_object('active',true,'premium',plan_id in ('empresa','corporativo'),'legacy',false,'manual',true,'plan_id',plan_id,'seats',seats,'paid_until',expires_at,'status','manual') into result
 from public.billing_manual_access where organization_id=target_org and expires_at>now();
 if result is not null then return result; end if;
 if account.legacy_exempt then return '{"active":true,"premium":true,"legacy":true,"seats":100000,"status":"legacy"}'::jsonb; end if;
 return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb;
end $$;

create function public.platform_companies(search_text text default '', access_filter text default '', page_number integer default 0) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
 perform public.require_platform_admin();
 if page_number is null or page_number<0 or page_number>100000 then raise exception 'Página inválida'; end if;
 if access_filter not in ('','paid','manual','legacy','unpaid','suspended') then raise exception 'Filtro inválido'; end if;
 with companies as (
  select o.id,o.name,o.time_zone,o.created_at,o.archived_at,u.email as owner_email,r.contact_email,r.plan_id as requested_plan,r.status as registration_status,
   (select count(*) from public.employees e where e.organization_id=o.id and e.active) as active_employees,
   public.billing_entitlement(o.id) as entitlement
  from public.organizations o join auth.users u on u.id=o.created_by left join public.organization_registrations r on r.organization_id=o.id
 ), filtered as (
  select * from companies where (coalesce(search_text,'')='' or name ilike '%'||left(search_text,120)||'%' or owner_email ilike '%'||left(search_text,120)||'%' or contact_email ilike '%'||left(search_text,120)||'%')
  and (access_filter='' or entitlement->>'status'=access_filter)
 )
 select jsonb_build_object('total',(select count(*) from filtered),
  'summary',jsonb_build_object('companies',(select count(*) from companies),'employees',(select coalesce(sum(active_employees),0) from companies),'paid',(select count(distinct s.organization_id) from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id where p.status='approved' and p.amount>=s.monthly_amount and p.period_start<=now() and p.period_end>now()),'suspended',(select count(*) from companies where entitlement->>'status'='suspended')),
  'companies',coalesce((select jsonb_agg(to_jsonb(page) order by page.created_at desc,page.id) from (select * from filtered order by created_at desc,id limit 25 offset page_number*25) page),'[]'::jsonb)) into result;
 return result;
end $$;

create function public.platform_company_detail(target_org uuid) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 perform public.require_platform_admin();
 if not exists(select 1 from public.organizations where id=target_org) then raise exception 'Empresa no encontrada'; end if;
 return jsonb_build_object(
  'organization',(select to_jsonb(o) from public.organizations o where id=target_org),
  'entitlement',public.billing_entitlement(target_org),
  'registration',(select to_jsonb(r) from public.organization_registrations r where organization_id=target_org),
  'members',coalesce((select jsonb_agg(jsonb_build_object('email',u.email,'role',m.role) order by m.role,u.email) from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=target_org),'[]'::jsonb),
  'subscriptions',coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from public.billing_subscriptions s where organization_id=target_org),'[]'::jsonb),
  'payments',coalesce((select jsonb_agg(to_jsonb(p) order by p.provider_updated_at desc) from (select p.* from public.billing_payments p join public.billing_subscriptions s on s.id=p.subscription_id where s.organization_id=target_org order by p.provider_updated_at desc limit 25) p),'[]'::jsonb),
  'audit',coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (select a.id,a.action,a.reason,a.details,a.created_at,u.email as actor_email from public.platform_audit a left join auth.users u on u.id=a.actor_id where a.organization_id=target_org order by a.created_at desc limit 25) a),'[]'::jsonb)
 );
end $$;

create function public.platform_manage_company(target_org uuid, requested_action text, action_reason text, requested_plan text default null, requested_seats integer default null, expires_at timestamptz default null) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare previous jsonb;
begin
 perform public.require_platform_admin();
 if action_reason is null or length(trim(action_reason)) not between 5 and 1000 then raise exception 'Indica un motivo de 5 a 1,000 caracteres.'; end if;
 perform 1 from public.organizations where id=target_org for update;
 if not found then raise exception 'Empresa no encontrada'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 previous:=public.billing_entitlement(target_org);
 if requested_action='suspend' then
  update public.billing_accounts set suspended_at=now() where organization_id=target_org;
 elsif requested_action='restore' then
  update public.billing_accounts set suspended_at=null where organization_id=target_org;
 elsif requested_action='grant_access' then
  if requested_plan is null or requested_plan not in ('basico','empresa','corporativo') or requested_seats is null or requested_seats not between 1 and 100000 or (requested_plan='basico' and requested_seats>25) or expires_at is null or expires_at<=now() or expires_at>now()+interval '366 days' then raise exception 'Revisa paquete, colaboradores y fecha de vencimiento (máximo un año).'; end if;
  if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El cupo debe cubrir a los colaboradores activos.'; end if;
  insert into public.billing_manual_access(organization_id,plan_id,seats,expires_at,granted_by,reason) values(target_org,requested_plan,requested_seats,expires_at,auth.uid(),trim(action_reason))
  on conflict(organization_id) do update set plan_id=excluded.plan_id,seats=excluded.seats,expires_at=excluded.expires_at,granted_by=excluded.granted_by,reason=excluded.reason;
 elsif requested_action='revoke_access' then
  delete from public.billing_manual_access where organization_id=target_org;
 elsif requested_action='confirm_registration' then
  update public.organization_registrations set status='confirmed' where organization_id=target_org;
  if not found then raise exception 'Esta empresa no tiene solicitud comercial.'; end if;
 else raise exception 'Acción inválida'; end if;
 insert into public.platform_audit(organization_id,actor_id,action,reason,details)
 values(target_org,auth.uid(),requested_action,trim(action_reason),jsonb_build_object('before',previous,'after',public.billing_entitlement(target_org),'plan',requested_plan,'seats',requested_seats,'expires_at',expires_at));
end $$;

-- Trial access must not prevent a customer from purchasing their first plan.
-- Reserve still reuses any open provider contract under its existing lock.
create or replace function public.reserve_billing_checkout(target_org uuid, requested_plan text, requested_seats integer) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s public.billing_subscriptions; price integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(target_org::text,7));
 if exists(select 1 from public.billing_accounts where organization_id=target_org and suspended_at is not null) then raise exception 'El servicio está suspendido. Contacta a soporte.'; end if;
 if requested_plan not in ('basico','empresa') or requested_plan is null or requested_seats is null or requested_seats not between 1 and 100000 or (requested_plan='basico' and requested_seats>25) then raise exception 'Paquete o cantidad inválidos'; end if;
 if (select count(*) from public.employees where organization_id=target_org and active)>requested_seats then raise exception 'El paquete debe cubrir a tus colaboradores activos'; end if;
 select * into s from public.billing_subscriptions where organization_id=target_org and status in ('creating','pending','authorized','paused');
 if found then return jsonb_build_object('created',false,'subscription',to_jsonb(s)); end if;
 if coalesce((public.billing_entitlement(target_org)->>'active')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'legacy')::boolean,false) and not coalesce((public.billing_entitlement(target_org)->>'manual')::boolean,false) then raise exception 'Tu periodo pagado sigue vigente. Espera al vencimiento para contratar otro paquete.'; end if;
 price:=case requested_plan when 'basico' then 29 else 45 end;
 insert into public.billing_subscriptions(organization_id,plan_id,seats,monthly_amount) values(target_org,requested_plan,requested_seats,price*requested_seats) returning * into s;
 return jsonb_build_object('created',true,'subscription',to_jsonb(s));
end $$;
revoke all on function public.is_platform_admin(),public.require_platform_admin(),public.bootstrap_platform_admin(text),public.platform_companies(text,text,integer),public.platform_company_detail(uuid),public.platform_manage_company(uuid,text,text,text,integer,timestamptz) from public,anon,authenticated;
grant execute on function public.is_platform_admin(),public.platform_companies(text,text,integer),public.platform_company_detail(uuid),public.platform_manage_company(uuid,text,text,text,integer,timestamptz) to authenticated;
grant execute on function public.bootstrap_platform_admin(text) to service_role;
