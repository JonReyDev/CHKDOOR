create index if not exists idx_employee_profiles_employee_org
  on public.employee_profiles (employee_id, organization_id);
