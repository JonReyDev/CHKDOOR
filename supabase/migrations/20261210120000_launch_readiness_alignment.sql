begin;

-- Keep explicit +1 numbers distinct from Mexican numbers. Rebuild the stored
-- generated key so existing rows use the corrected normalization as well.
create or replace function public.normalize_employee_phone(raw_phone text)
returns text language sql immutable strict set search_path=pg_catalog as $$
  select case
    when digits ~ '^521[0-9]{10}$' then '52'||right(digits,10)
    when digits ~ '^52[0-9]{10}$' then digits
    when digits ~ '^[0-9]{10}$' then '52'||digits
    else digits
  end
  from (select regexp_replace(raw_phone,'[^0-9]','','g') as digits) n
$$;
revoke all on function public.normalize_employee_phone(text) from public,anon;
grant execute on function public.normalize_employee_phone(text) to authenticated,service_role;

drop index if exists public.employees_company_phone_unique;
drop index if exists public.employees_unassigned_phone_unique;
drop index if exists public.employees_phone_lookup;
alter table public.employees drop column phone_key;
alter table public.employees add column phone_key text generated always as (public.normalize_employee_phone(phone)) stored;
create unique index employees_company_phone_unique on public.employees(organization_id,phone_key) where organization_id is not null;
create unique index employees_unassigned_phone_unique on public.employees(phone_key) where organization_id is null;
create index employees_phone_lookup on public.employees(phone_key);
update public.whatsapp_vacation_drafts d set sender_phone=e.phone_key
from public.employees e where d.employee_id=e.id and d.organization_id=e.organization_id
 and d.sender_phone is distinct from e.phone_key and d.expires_at>now();

-- Existing unpaid registration requests are the SPEI subscription requests.
-- Let owners revise a pending seat count, but never silently change an
-- approved request or create a new request while an old recurring contract
-- may still charge outside CHKDor.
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


-- Preserve historical acceptance rows while requiring the December 10 terms,
-- privacy notice and data-processing agreement for new account actions.
alter table public.legal_acceptances drop constraint if exists legal_acceptances_document_version_check;
alter table public.legal_acceptances add constraint legal_acceptances_document_version_check
 check (document_version in ('2026-12-03','2026-12-10'));

create or replace function public.register_organization(
  p_name text, p_time_zone text, p_plan text, p_employee_count integer,
  p_tax_id text, p_contact_email text, p_contact_phone text
) returns public.organizations
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare company public.organizations; accepted_dpa uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para registrar una empresa.'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 120 then raise exception 'Escribe el nombre de la empresa.'; end if;
  if p_plan is null or p_plan not in ('basico','empresa','corporativo') then raise exception 'Selecciona un paquete válido.'; end if;
  if p_employee_count is null or p_employee_count not between 1 and 100000 then raise exception 'Indica la cantidad de colaboradores.'; end if;
  if p_plan = 'basico' and p_employee_count > 25 then raise exception 'El paquete Básico admite hasta 25 colaboradores.'; end if;
  if p_contact_email is null or length(p_contact_email) > 254 or p_contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Escribe un correo de contacto válido.'; end if;
  if length(coalesce(p_tax_id,'')) > 13 or length(coalesce(p_contact_phone,'')) > 30 then raise exception 'Revisa el RFC y el teléfono.'; end if;
  if p_time_zone is null or p_time_zone not in ('America/Mexico_City','America/Monterrey','America/Tijuana','America/Cancun','America/Merida') then raise exception 'Selecciona una zona horaria válida.'; end if;

  select id into accepted_dpa from public.legal_acceptances
   where user_id=auth.uid() and organization_id is null and document_type='data_processing' and document_version='2026-12-10'
   order by accepted_at desc limit 1 for update;
  if accepted_dpa is null then raise exception 'Acepta el acuerdo de tratamiento de datos vigente antes de registrar la empresa.'; end if;

  insert into public.organizations(name,time_zone,created_by) values(trim(p_name),p_time_zone,auth.uid()) returning * into company;
  insert into public.organization_members(organization_id,user_id,role) values(company.id,auth.uid(),'owner');
  insert into public.organization_registrations(organization_id,plan_id,employee_count,tax_id,contact_email,contact_phone)
   values(company.id,p_plan,p_employee_count,nullif(upper(trim(p_tax_id)),''),trim(p_contact_email),nullif(trim(p_contact_phone),''));
  update public.legal_acceptances set organization_id=company.id where id=accepted_dpa;
  return company;
end;
$$;
revoke all on function public.register_organization(text,text,text,integer,text,text,text) from public,anon;
grant execute on function public.register_organization(text,text,text,integer,text,text,text) to authenticated;

notify pgrst,'reload schema';
commit;
