-- Add job title to the employee directory and store sensitive employment data
-- separately so normal organization members cannot read it.
alter table public.employees
  add column if not exists role text not null default 'Equipo';

alter table public.employees
  add constraint employees_role_not_blank
    check (length(trim(role)) between 1 and 100);

create table if not exists public.employee_profiles (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employment_type text not null check (employment_type in ('empresa', 'hogar')),
  nss text not null default '' check (nss = '' or nss ~ '^[0-9]{11}$'),
  hire_date date not null,
  salary_type text not null check (salary_type in ('fijo', 'variable', 'mixto')),
  fortnight_salary numeric(12,2) not null check (fortnight_salary between 0 and 10000000),
  aguinaldo_days numeric(6,2) not null check (aguinaldo_days between 0 and 365),
  vacation_days numeric(6,2) not null check (vacation_days between 0 and 365),
  vacation_premium numeric(7,2) not null check (vacation_premium between 0 and 1000),
  updated_at timestamptz not null default now()
);

create index if not exists idx_employee_profiles_org
  on public.employee_profiles (organization_id, employee_id);

alter table public.employee_profiles enable row level security;
grant select, insert, update, delete on public.employee_profiles to authenticated;

drop policy if exists employee_profiles_select_admin on public.employee_profiles;
create policy employee_profiles_select_admin
  on public.employee_profiles for select to authenticated
  using (public.is_org_admin(organization_id));

drop policy if exists employee_profiles_insert_admin on public.employee_profiles;
create policy employee_profiles_insert_admin
  on public.employee_profiles for insert to authenticated
  with check (public.is_org_admin(organization_id));

drop policy if exists employee_profiles_update_admin on public.employee_profiles;
create policy employee_profiles_update_admin
  on public.employee_profiles for update to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

drop policy if exists employee_profiles_delete_admin on public.employee_profiles;
create policy employee_profiles_delete_admin
  on public.employee_profiles for delete to authenticated
  using (public.is_org_admin(organization_id));;
