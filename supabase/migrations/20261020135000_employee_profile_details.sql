alter table public.employee_profiles
  add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.employee_profiles
  add constraint employee_profiles_details_object
    check (jsonb_typeof(details) = 'object');
