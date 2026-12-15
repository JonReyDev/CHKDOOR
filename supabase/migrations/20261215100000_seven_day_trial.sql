begin;

alter table public.legal_acceptances drop constraint if exists legal_acceptances_document_version_check;
alter table public.legal_acceptances add constraint legal_acceptances_document_version_check
  check (document_version in ('2026-12-03','2026-12-10','2026-12-15'));

create or replace function public.register_organization(
  p_name text, p_time_zone text, p_plan text, p_employee_count integer,
  p_tax_id text, p_contact_email text, p_contact_phone text
) returns public.organizations
language plpgsql security definer set search_path=pg_catalog,public as $$
declare company public.organizations; accepted_dpa uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para registrar una empresa.'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 120 then raise exception 'Escribe el nombre de la empresa.'; end if;
  if p_plan is null or p_plan not in ('basico','empresa','corporativo') then raise exception 'Selecciona un paquete válido.'; end if;
  if p_employee_count is null or p_employee_count not between 1 and 100000 then raise exception 'Indica la cantidad de colaboradores.'; end if;
  if p_plan = 'basico' and p_employee_count > 25 then raise exception 'El paquete Básico admite hasta 25 colaboradores.'; end if;
  if p_contact_email is null or length(p_contact_email)>254 or p_contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Escribe un correo de contacto válido.'; end if;
  if length(coalesce(p_tax_id,''))>13 or length(coalesce(p_contact_phone,''))>30 then raise exception 'Revisa el RFC y el teléfono.'; end if;
  if p_time_zone is null or p_time_zone not in ('America/Mexico_City','America/Monterrey','America/Tijuana','America/Cancun','America/Merida') then raise exception 'Selecciona una zona horaria válida.'; end if;

  select id into accepted_dpa from public.legal_acceptances
   where user_id=auth.uid() and organization_id is null and document_type='data_processing' and document_version='2026-12-15'
   order by accepted_at desc limit 1 for update;
  if accepted_dpa is null then raise exception 'Acepta el acuerdo de tratamiento de datos vigente antes de registrar la empresa.'; end if;

  insert into public.organizations(name,time_zone,created_by) values(trim(p_name),p_time_zone,auth.uid()) returning * into company;
  insert into public.organization_members(organization_id,user_id,role) values(company.id,auth.uid(),'owner');
  insert into public.organization_registrations(organization_id,plan_id,employee_count,tax_id,contact_email,contact_phone)
   values(company.id,p_plan,p_employee_count,nullif(upper(trim(p_tax_id)),''),trim(p_contact_email),nullif(trim(p_contact_phone),''));
  update public.legal_acceptances set organization_id=company.id where id=accepted_dpa;
  return company;
end $$;
revoke all on function public.register_organization(text,text,text,integer,text,text,text) from public,anon;
grant execute on function public.register_organization(text,text,text,integer,text,text,text) to authenticated;

create or replace function public.platform_companies(search_text text default '', access_filter text default '', page_number integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  perform public.require_platform_admin();
  if page_number is null or page_number<0 or page_number>100000 then raise exception 'Página inválida'; end if;
  if access_filter not in ('','paid','trial','trial_expired','manual','legacy','unpaid','suspended') then raise exception 'Filtro inválido'; end if;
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

create table public.billing_trials (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
alter table public.billing_trials enable row level security;
revoke all on public.billing_trials from public, anon, authenticated;

create function public.start_organization_trial()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.status = 'pending' then
    insert into public.billing_trials(organization_id,starts_at,ends_at)
    values(new.organization_id,now(),now()+interval '7 days')
    on conflict (organization_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.start_organization_trial() from public,anon,authenticated;
create trigger organization_registration_trial
  after insert on public.organization_registrations
  for each row execute function public.start_organization_trial();

-- Signup now starts a no-card trial; it no longer creates a payment request.
drop trigger if exists registration_spei_request on public.organization_registrations;
drop function if exists public.create_registration_spei_request();

create or replace function public.billing_entitlement(target_org uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare account public.billing_accounts; result jsonb; trial_row public.billing_trials; registration public.organization_registrations;
begin
  select * into account from public.billing_accounts where organization_id=target_org;
  if not found then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb; end if;
  if account.suspended_at is not null then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"suspended"}'::jsonb; end if;

  select jsonb_build_object('active',true,'premium',true,'legacy',false,'plan_id',s.plan_id,'seats',s.seats,'paid_until',p.period_end,'status','paid') into result
  from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id
  where s.organization_id=target_org and p.status='approved' and p.amount>=s.monthly_amount
    and p.period_start<=now() and p.period_end>now()
  order by p.period_end desc limit 1;
  if result is not null then return result; end if;

  select jsonb_build_object('active',true,'premium',plan_id in ('empresa','corporativo'),'legacy',false,'manual',true,'plan_id',plan_id,'seats',seats,'paid_until',expires_at,'status','manual') into result
  from public.billing_manual_access where organization_id=target_org and expires_at>now();
  if result is not null then return result; end if;
  if account.legacy_exempt then return '{"active":true,"premium":true,"legacy":true,"seats":100000,"status":"legacy"}'::jsonb; end if;

  select * into trial_row from public.billing_trials where organization_id=target_org;
  if found then
    select * into registration from public.organization_registrations where organization_id=target_org;
    if trial_row.starts_at<=now() and trial_row.ends_at>now() then
      return jsonb_build_object('active',true,'premium',true,'legacy',false,'trial',true,
        'plan_id',coalesce(registration.plan_id,'empresa'),'seats',coalesce(registration.employee_count,1),
        'trial_starts_at',trial_row.starts_at,'trial_ends_at',trial_row.ends_at,'paid_until',trial_row.ends_at,'status','trial');
    end if;
    if trial_row.ends_at<=now() then
      return jsonb_build_object('active',false,'premium',false,'legacy',false,'trial',true,
        'plan_id',coalesce(registration.plan_id,'empresa'),'seats',coalesce(registration.employee_count,1),
        'trial_starts_at',trial_row.starts_at,'trial_ends_at',trial_row.ends_at,'paid_until',trial_row.ends_at,'status','trial_expired');
    end if;
  end if;
  return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb;
end $$;

notify pgrst,'reload schema';
commit;
