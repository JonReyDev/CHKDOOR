-- Requested packages are commercial requests, never proof of payment.
create table public.organization_registrations (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  plan_id text not null check (plan_id in ('basico', 'empresa', 'corporativo')),
  employee_count integer not null check (employee_count between 1 and 100000),
  tax_id text,
  contact_email text not null,
  contact_phone text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now()
);
alter table public.organization_registrations enable row level security;
revoke all on public.organization_registrations from anon, authenticated;
grant select on public.organization_registrations to authenticated;
create policy registration_select_admin on public.organization_registrations
  for select to authenticated using (public.is_org_admin(organization_id));

create function public.register_organization(
  p_name text, p_time_zone text, p_plan text, p_employee_count integer,
  p_tax_id text, p_contact_email text, p_contact_phone text
) returns public.organizations
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare company public.organizations;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para registrar una empresa.'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 120 then raise exception 'Escribe el nombre de la empresa.'; end if;
  if p_plan is null or p_plan not in ('basico','empresa','corporativo') then raise exception 'Selecciona un paquete válido.'; end if;
  if p_employee_count is null or p_employee_count not between 1 and 100000 then raise exception 'Indica la cantidad de colaboradores.'; end if;
  if p_plan = 'basico' and p_employee_count > 25 then raise exception 'El paquete Básico admite hasta 25 colaboradores.'; end if;
  if p_contact_email is null or length(p_contact_email) > 254 or p_contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Escribe un correo de contacto válido.'; end if;
  if length(coalesce(p_tax_id,'')) > 13 or length(coalesce(p_contact_phone,'')) > 30 then raise exception 'Revisa el RFC y el teléfono.'; end if;
  if p_time_zone is null or p_time_zone not in ('America/Mexico_City','America/Monterrey','America/Tijuana','America/Cancun','America/Merida') then raise exception 'Selecciona una zona horaria válida.'; end if;
  insert into public.organizations(name, time_zone, created_by) values(trim(p_name),p_time_zone,auth.uid()) returning * into company;
  insert into public.organization_members(organization_id,user_id,role) values(company.id,auth.uid(),'owner');
  insert into public.organization_registrations(organization_id,plan_id,employee_count,tax_id,contact_email,contact_phone)
    values(company.id,p_plan,p_employee_count,nullif(upper(trim(p_tax_id)),''),trim(p_contact_email),nullif(trim(p_contact_phone),''));
  return company;
end;
$$;
revoke all on function public.register_organization(text,text,text,integer,text,text,text) from public, anon;
grant execute on function public.register_organization(text,text,text,integer,text,text,text) to authenticated;
