begin;

alter table public.organizations
  add column if not exists legal_name text not null default '',
  add column if not exists rfc text not null default '',
  add column if not exists imss_employer_registration text not null default '';

create table if not exists public.work_centers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  address text not null check (length(trim(address)) between 1 and 500),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, name)
);

alter table public.work_centers enable row level security;
grant select, insert, update, delete on public.work_centers to authenticated;

create policy work_centers_select_member
  on public.work_centers for select to authenticated
  using (public.is_org_member(organization_id));
create policy work_centers_insert_admin
  on public.work_centers for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy work_centers_update_admin
  on public.work_centers for update to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));
create policy work_centers_delete_admin
  on public.work_centers for delete to authenticated
  using (public.is_org_admin(organization_id));

alter table public.employees
  add column if not exists employee_number text,
  add column if not exists department text not null default '',
  add column if not exists work_center_id uuid;

with saved_numbers as (
  select e.id, e.organization_id, nullif(trim(p.details #>> '{laboral,numEmpleado}'), '') as employee_number,
    nullif(trim(p.details #>> '{laboral,departamento}'), '') as department
  from public.employees e
  join public.employee_profiles p on p.employee_id = e.id and p.organization_id = e.organization_id
), unique_numbers as (
  select organization_id, lower(trim(employee_number)) as normalized_number
  from saved_numbers
  where employee_number is not null
  group by organization_id, lower(trim(employee_number))
  having count(*) = 1
)
update public.employees e
set employee_number = s.employee_number,
    department = coalesce(s.department, e.department)
from saved_numbers s
join unique_numbers u
  on u.organization_id = s.organization_id
  and u.normalized_number = lower(trim(s.employee_number))
where s.id = e.id
  and s.employee_number is not null
  and (e.employee_number is null or trim(e.employee_number) = '');

create unique index if not exists employees_org_employee_number_uidx
  on public.employees (organization_id, lower(trim(employee_number)))
  where employee_number is not null and trim(employee_number) <> '';

alter table public.employees
  add constraint employees_work_center_org_fkey
  foreign key (work_center_id, organization_id)
  references public.work_centers (id, organization_id)
  on delete restrict;

create table public.employee_work_center_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  employee_id uuid not null,
  work_center_id uuid not null,
  starts_on date not null,
  ends_on date,
  created_at timestamptz not null default now(),
  foreign key (employee_id, organization_id)
    references public.employees (id, organization_id) on delete cascade,
  foreign key (work_center_id, organization_id)
    references public.work_centers (id, organization_id) on delete restrict,
  check (ends_on is null or ends_on >= starts_on)
);

create unique index employee_work_center_one_current
  on public.employee_work_center_assignments (employee_id)
  where ends_on is null;
create index employee_work_center_period_idx
  on public.employee_work_center_assignments (organization_id, work_center_id, starts_on, ends_on);

alter table public.employee_work_center_assignments enable row level security;
grant select on public.employee_work_center_assignments to authenticated;
create policy employee_work_center_assignments_select_member
  on public.employee_work_center_assignments for select to authenticated
  using (public.is_org_member(organization_id));

create function public.capture_employee_work_center_assignment() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare local_day date; current_assignment public.employee_work_center_assignments;
begin
  if tg_op = 'UPDATE'
    and new.work_center_id is not distinct from old.work_center_id
    and new.active is not distinct from old.active then
    return new;
  end if;

  select (now() at time zone o.time_zone)::date into local_day
  from public.organizations o where o.id = new.organization_id;
  select * into current_assignment
  from public.employee_work_center_assignments
  where employee_id = new.id and ends_on is null
  for update;

  if current_assignment.id is not null then
    if tg_op = 'UPDATE' and old.active and not new.active then
      update public.employee_work_center_assignments
      set ends_on = local_day
      where id = current_assignment.id;
    elsif current_assignment.starts_on < local_day then
      update public.employee_work_center_assignments
      set ends_on = local_day - 1
      where id = current_assignment.id;
    else
      delete from public.employee_work_center_assignments
      where id = current_assignment.id;
    end if;
  end if;

  if new.active and new.work_center_id is not null then
    insert into public.employee_work_center_assignments
      (organization_id, employee_id, work_center_id, starts_on)
    values (new.organization_id, new.id, new.work_center_id, local_day);
  end if;
  return new;
end
$$;

create trigger capture_employee_work_center_assignment
  after insert or update of work_center_id, active on public.employees
  for each row execute function public.capture_employee_work_center_assignment();

alter table public.clock_entries add column if not exists work_center_id uuid;
alter table public.attendance_incidents add column if not exists work_center_id uuid;

alter table public.clock_entries
  add constraint clock_entries_work_center_org_fkey
  foreign key (work_center_id, organization_id)
  references public.work_centers (id, organization_id)
  on delete restrict;

alter table public.attendance_incidents
  add constraint attendance_incidents_work_center_org_fkey
  foreign key (work_center_id, organization_id)
  references public.work_centers (id, organization_id)
  on delete restrict;

create function public.capture_attendance_work_center() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare local_day date; zone text;
begin
  if tg_table_name = 'clock_entries' then
    if new.correction_of_entry_id is not null then
      select work_center_id into new.work_center_id
      from public.clock_entries
      where id = new.correction_of_entry_id
        and organization_id = new.organization_id
        and employee_id = new.employee_id;
      return new;
    end if;
    select time_zone into zone from public.organizations where id = new.organization_id;
    local_day := (new.timestamp at time zone zone)::date;
  else
    local_day := new.incident_date;
  end if;

  select work_center_id into new.work_center_id
  from public.employee_work_center_assignments
  where employee_id = new.employee_id
    and organization_id = new.organization_id
    and starts_on <= local_day
    and (ends_on is null or ends_on >= local_day)
  order by starts_on desc
  limit 1;
  return new;
end
$$;

create trigger capture_clock_entry_work_center
  before insert on public.clock_entries
  for each row execute function public.capture_attendance_work_center();
create trigger capture_incident_work_center
  before insert on public.attendance_incidents
  for each row execute function public.capture_attendance_work_center();

revoke all on function public.capture_attendance_work_center() from public, anon, authenticated;
revoke all on function public.capture_employee_work_center_assignment() from public, anon, authenticated;

commit;
