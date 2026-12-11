create table public.absence_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  policy_key text not null check (policy_key in ('sick_leave', 'vacation')),
  name text not null check (length(trim(name)) between 1 and 120),
  allocation_days numeric(6,2) not null check (allocation_days >= 0),
  accrual_period text not null default 'year' check (accrual_period = 'year'),
  carryover_days numeric(6,2) not null default 0 check (carryover_days >= 0),
  approval_mode text not null check (approval_mode in ('automatic', 'manager')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, policy_key),
  unique (id, organization_id)
);

create table public.absence_policy_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  policy_id uuid not null,
  starts_on date not null default current_date,
  ends_on date,
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on),
  unique (employee_id, policy_id),
  foreign key (policy_id, organization_id)
    references public.absence_policies(id, organization_id) on delete cascade
);

create table public.organization_holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  holiday_date date not null,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (organization_id, holiday_date, name)
);

create index absence_assignments_org_start
  on public.absence_policy_assignments (organization_id, starts_on, employee_id);
create index organization_holidays_org_date
  on public.organization_holidays (organization_id, holiday_date);

alter table public.absence_policies enable row level security;
alter table public.absence_policy_assignments enable row level security;
alter table public.organization_holidays enable row level security;

grant select, insert, update, delete on public.absence_policies to authenticated;
grant select, insert, update, delete on public.absence_policy_assignments to authenticated;
grant select, insert, update, delete on public.organization_holidays to authenticated;

create policy absence_policies_select_member on public.absence_policies
  for select to authenticated using (public.is_org_member(organization_id));
create policy absence_policies_write_admin on public.absence_policies
  for all to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

create policy absence_assignments_select_member on public.absence_policy_assignments
  for select to authenticated using (public.is_org_member(organization_id));
create policy absence_assignments_write_admin on public.absence_policy_assignments
  for all to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

create policy organization_holidays_select_member on public.organization_holidays
  for select to authenticated using (public.is_org_member(organization_id));
create policy organization_holidays_write_admin on public.organization_holidays
  for all to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

create function public.seed_default_absence_policies()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.absence_policies
    (organization_id, policy_key, name, allocation_days, accrual_period, carryover_days, approval_mode)
  values
    (new.id, 'sick_leave', 'Días de Enfermedad - Demo', 10, 'year', 0, 'automatic'),
    (new.id, 'vacation', 'Vacaciones - Demo', 15, 'year', 0, 'manager')
  on conflict (organization_id, policy_key) do nothing;
  return new;
end;
$$;

revoke all on function public.seed_default_absence_policies() from public, anon, authenticated;

insert into public.absence_policies
  (organization_id, policy_key, name, allocation_days, accrual_period, carryover_days, approval_mode)
select o.id, defaults.policy_key, defaults.name, defaults.allocation_days, 'year', 0, defaults.approval_mode
from public.organizations o
cross join (values
  ('sick_leave', 'Días de Enfermedad - Demo', 10::numeric, 'automatic'),
  ('vacation', 'Vacaciones - Demo', 15::numeric, 'manager')
) as defaults(policy_key, name, allocation_days, approval_mode)
on conflict (organization_id, policy_key) do nothing;

create trigger seed_absence_policies_after_organization_insert
  after insert on public.organizations
  for each row execute function public.seed_default_absence_policies();

create function public.validate_absence_policy_assignment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.employees
    where id = new.employee_id and organization_id = new.organization_id
  ) then
    raise exception 'El empleado no pertenece a esta empresa.';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_absence_policy_assignment() from public, anon, authenticated;

create trigger validate_absence_policy_assignment_before_write
  before insert or update on public.absence_policy_assignments
  for each row execute function public.validate_absence_policy_assignment();
