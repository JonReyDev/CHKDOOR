alter table public.attendance_incidents
  add column if not exists source text not null default 'automatic'
  check (source in ('automatic', 'manual'));;
