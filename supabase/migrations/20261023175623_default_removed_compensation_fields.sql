alter table public.employee_profiles
  alter column employment_type set default 'empresa',
  alter column nss set default '',
  alter column salary_type set default 'fijo',
  alter column fortnight_salary set default 0,
  alter column aguinaldo_days set default 0,
  alter column vacation_days set default 0,
  alter column vacation_premium set default 0;;
