create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  document_type text not null check (document_type in ('terms', 'privacy', 'data_processing', 'recurring_billing')),
  document_version text not null check (document_version = '2026-12-03'),
  accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists legal_acceptances_user_created_idx
  on public.legal_acceptances (user_id, created_at desc);
create index if not exists legal_acceptances_organization_idx
  on public.legal_acceptances (organization_id, created_at desc);

alter table public.legal_acceptances enable row level security;

drop policy if exists legal_acceptances_select_own on public.legal_acceptances;
create policy legal_acceptances_select_own on public.legal_acceptances
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists legal_acceptances_insert_own on public.legal_acceptances;
create policy legal_acceptances_insert_own on public.legal_acceptances
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (organization_id is null or exists (
      select 1 from public.organization_members m
      where m.organization_id = legal_acceptances.organization_id
        and m.user_id = (select auth.uid()) and m.role = 'owner'
    ))
  );

drop policy if exists legal_acceptances_update_own on public.legal_acceptances;
create policy legal_acceptances_update_own on public.legal_acceptances
  for update to authenticated using (user_id = (select auth.uid())) with check (
    user_id = (select auth.uid())
    and (organization_id is null or exists (
      select 1 from public.organization_members m
      where m.organization_id = legal_acceptances.organization_id
        and m.user_id = (select auth.uid()) and m.role = 'owner'
    ))
  );

grant select, insert, update on public.legal_acceptances to authenticated;

create or replace function public.stamp_legal_acceptance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.accepted_at := now();
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists stamp_legal_acceptance on public.legal_acceptances;
create trigger stamp_legal_acceptance
  before insert on public.legal_acceptances
  for each row execute function public.stamp_legal_acceptance();
revoke all on function public.stamp_legal_acceptance() from public, anon, authenticated;

create or replace function public.protect_legal_acceptance_evidence()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id
    or new.document_type is distinct from old.document_type
    or new.document_version is distinct from old.document_version
    or new.accepted_at is distinct from old.accepted_at
    or (old.organization_id is not null and new.organization_id is distinct from old.organization_id
      and not (new.organization_id is null and pg_trigger_depth() > 1)) then
    raise exception 'La evidencia de aceptación no se puede modificar.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_legal_acceptance_evidence on public.legal_acceptances;
create trigger protect_legal_acceptance_evidence
  before update on public.legal_acceptances
  for each row execute function public.protect_legal_acceptance_evidence();
revoke all on function public.protect_legal_acceptance_evidence() from public, anon, authenticated;

create or replace function public.record_signup_legal_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  terms_version text := new.raw_user_meta_data ->> 'chk_dor_terms_version';
  privacy_version text := new.raw_user_meta_data ->> 'chk_dor_privacy_version';
begin
  if terms_version is not null and privacy_version is not null then
    insert into public.legal_acceptances (user_id, document_type, document_version, accepted_at)
    values (new.id, 'terms', terms_version, now());
    insert into public.legal_acceptances (user_id, document_type, document_version, accepted_at)
    values (new.id, 'privacy', privacy_version, now());
  end if;
  return new;
end;
$$;

drop trigger if exists record_signup_legal_acceptance on auth.users;
create trigger record_signup_legal_acceptance
  after insert on auth.users
  for each row execute function public.record_signup_legal_acceptance();

revoke all on function public.record_signup_legal_acceptance() from public, anon, authenticated;

create or replace function public.register_organization(
  p_name text, p_time_zone text, p_plan text, p_employee_count integer,
  p_tax_id text, p_contact_email text, p_contact_phone text
) returns public.organizations
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  company public.organizations;
  accepted_dpa uuid;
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
  where user_id = auth.uid() and organization_id is null
    and document_type = 'data_processing' and document_version = '2026-12-03'
  order by accepted_at desc limit 1 for update;
  if accepted_dpa is null then raise exception 'Acepta el acuerdo de tratamiento de datos antes de registrar la empresa.'; end if;

  insert into public.organizations(name, time_zone, created_by)
  values(trim(p_name), p_time_zone, auth.uid()) returning * into company;
  insert into public.organization_members(organization_id,user_id,role)
  values(company.id,auth.uid(),'owner');
  insert into public.organization_registrations(organization_id,plan_id,employee_count,tax_id,contact_email,contact_phone)
  values(company.id,p_plan,p_employee_count,nullif(upper(trim(p_tax_id)),''),trim(p_contact_email),nullif(trim(p_contact_phone),''));
  update public.legal_acceptances set organization_id = company.id where id = accepted_dpa;
  return company;
end;
$$;

revoke all on function public.register_organization(text,text,text,integer,text,text,text) from public, anon;
grant execute on function public.register_organization(text,text,text,integer,text,text,text) to authenticated;
