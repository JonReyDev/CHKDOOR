alter table public.work_schedules add column if not exists lunch_minutes integer not null default 0 check (lunch_minutes between 0 and 600);;
