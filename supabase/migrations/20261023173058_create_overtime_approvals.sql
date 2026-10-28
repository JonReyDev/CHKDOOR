create table public.overtime_approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null,
  work_date date not null,
  approved_hours numeric(8,2) not null check (approved_hours > 0 and approved_hours <= 24),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now(),
  unique (organization_id, employee_id, work_date),
  foreign key (employee_id, organization_id)
    references public.employees (id, organization_id) on delete cascade
);
create index overtime_approvals_org_date_idx on public.overtime_approvals (organization_id, work_date);
alter table public.overtime_approvals enable row level security;
grant select, insert, update, delete on table public.overtime_approvals to authenticated;
revoke all on table public.overtime_approvals from anon;
create policy overtime_approvals_select_member on public.overtime_approvals
  for select to authenticated using (public.is_org_member(organization_id));
create policy overtime_approvals_insert_admin on public.overtime_approvals
  for insert to authenticated with check (public.is_org_admin(organization_id));
create policy overtime_approvals_update_admin on public.overtime_approvals
  for update to authenticated using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));
create policy overtime_approvals_delete_admin on public.overtime_approvals
  for delete to authenticated using (public.is_org_admin(organization_id));;
