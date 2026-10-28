-- Enforce that a profile's employee belongs to the same company as the profile.
alter table public.employees
  add constraint employees_id_organization_unique unique (id, organization_id);

alter table public.employee_profiles
  add constraint employee_profiles_employee_organization_fkey
  foreign key (employee_id, organization_id)
  references public.employees (id, organization_id)
  on delete cascade;
