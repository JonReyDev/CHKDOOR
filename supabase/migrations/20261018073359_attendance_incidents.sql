-- Company-scoped attendance incidents and audit trail for manual resolutions.
create table if not exists public.attendance_incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  incident_date date not null,
  incident_type text not null check (incident_type in ('late_arrival', 'missing_check_in', 'missing_check_out')),
  scheduled_at timestamptz not null,
  detected_at timestamptz not null default now(),
  related_entry_id uuid references public.clock_entries(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'resolved', 'excused')),
  resolution_note text,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, employee_id, incident_date, incident_type),
  check (
    (status = 'open' and resolved_at is null)
    or (status in ('resolved', 'excused') and resolved_at is not null)
  )
);

create index if not exists idx_attendance_incidents_org_status_date
  on public.attendance_incidents (organization_id, status, incident_date desc);
create index if not exists idx_attendance_incidents_employee_date
  on public.attendance_incidents (organization_id, employee_id, incident_date desc);

alter table public.attendance_incidents enable row level security;
grant select, insert, update, delete on public.attendance_incidents to authenticated;

drop policy if exists attendance_incidents_select_member on public.attendance_incidents;
create policy attendance_incidents_select_member
  on public.attendance_incidents for select to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists attendance_incidents_insert_admin on public.attendance_incidents;
create policy attendance_incidents_insert_admin
  on public.attendance_incidents for insert to authenticated
  with check (public.is_org_admin(organization_id));

drop policy if exists attendance_incidents_update_admin on public.attendance_incidents;
create policy attendance_incidents_update_admin
  on public.attendance_incidents for update to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

drop policy if exists attendance_incidents_delete_admin on public.attendance_incidents;
create policy attendance_incidents_delete_admin
  on public.attendance_incidents for delete to authenticated
  using (public.is_org_admin(organization_id));
;
