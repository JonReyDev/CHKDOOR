-- Multi-company foundation for CHKDOOR.
-- Apply only after this repository is linked to the intended Supabase project.
-- Existing employee/attendance rows intentionally remain unassigned (organization_id NULL)
-- until an authorized owner maps them to a company.

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  time_zone text not null default 'America/Mexico_City',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'manager', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

-- This helper only answers whether the current authenticated user belongs to a company.
-- The fixed search_path and restricted execute grant prevent caller-controlled object lookup.
create or replace function public.is_org_member(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = target_org_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_org_admin(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = target_org_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  );
$$;

revoke all on function public.is_org_member(uuid) from public, anon;
revoke all on function public.is_org_admin(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.is_org_admin(uuid) to authenticated;

create table if not exists public.work_schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null default 'Jornada principal',
  weekday smallint not null check (weekday between 0 and 6), -- 0 Sunday through 6 Saturday
  starts_at time not null,
  ends_at time not null,
  grace_minutes integer not null default 15 check (grace_minutes between 0 and 180),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name, weekday),
  check (starts_at <> ends_at)
);

alter table public.employees add column if not exists organization_id uuid references public.organizations(id) on delete restrict;
alter table public.clock_entries add column if not exists organization_id uuid references public.organizations(id) on delete restrict;
alter table public.clock_entries add column if not exists correction_of_entry_id uuid references public.clock_entries(id) on delete set null;
alter table public.clock_entries add column if not exists correction_note text;
alter table public.payrolls add column if not exists organization_id uuid references public.organizations(id) on delete restrict;
alter table public.payroll_items add column if not exists organization_id uuid references public.organizations(id) on delete restrict;

create index if not exists idx_org_members_user on public.organization_members(user_id, organization_id);
create index if not exists idx_work_schedules_org_weekday on public.work_schedules(organization_id, weekday) where active;
create index if not exists idx_employees_org on public.employees(organization_id, name);
create index if not exists idx_clock_entries_org_timestamp on public.clock_entries(organization_id, timestamp desc);
create index if not exists idx_payrolls_org_period on public.payrolls(organization_id, start_date, end_date);

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.work_schedules enable row level security;
alter table public.employees enable row level security;
alter table public.clock_entries enable row level security;
alter table public.payrolls enable row level security;
alter table public.payroll_items enable row level security;

-- Remove the legacy world-readable/world-writable policies from the original single-tenant app.
drop policy if exists anon_select_employees on public.employees;
drop policy if exists anon_insert_employees on public.employees;
drop policy if exists anon_update_employees on public.employees;
drop policy if exists anon_delete_employees on public.employees;
drop policy if exists anon_select_clock_entries on public.clock_entries;
drop policy if exists anon_insert_clock_entries on public.clock_entries;
drop policy if exists anon_update_clock_entries on public.clock_entries;
drop policy if exists anon_delete_clock_entries on public.clock_entries;
drop policy if exists anon_select_payrolls on public.payrolls;
drop policy if exists anon_insert_payrolls on public.payrolls;
drop policy if exists anon_update_payrolls on public.payrolls;
drop policy if exists anon_delete_payrolls on public.payrolls;
drop policy if exists anon_select_payroll_items on public.payroll_items;
drop policy if exists anon_insert_payroll_items on public.payroll_items;
drop policy if exists anon_update_payroll_items on public.payroll_items;
drop policy if exists anon_delete_payroll_items on public.payroll_items;

-- Also remove policies from earlier iterations if their names differ.
drop policy if exists employees_select_policy on public.employees;
drop policy if exists employees_insert_policy on public.employees;
drop policy if exists employees_update_policy on public.employees;
drop policy if exists employees_delete_policy on public.employees;
drop policy if exists clock_entries_select_policy on public.clock_entries;
drop policy if exists clock_entries_insert_policy on public.clock_entries;
drop policy if exists clock_entries_update_policy on public.clock_entries;
drop policy if exists clock_entries_delete_policy on public.clock_entries;
drop policy if exists payrolls_select_policy on public.payrolls;
drop policy if exists payrolls_insert_policy on public.payrolls;
drop policy if exists payrolls_update_policy on public.payrolls;
drop policy if exists payrolls_delete_policy on public.payrolls;
drop policy if exists payroll_items_select_policy on public.payroll_items;
drop policy if exists payroll_items_insert_policy on public.payroll_items;
drop policy if exists payroll_items_update_policy on public.payroll_items;
drop policy if exists payroll_items_delete_policy on public.payroll_items;

create policy organizations_select_member
  on public.organizations for select to authenticated
  using (created_by = (select auth.uid()) or public.is_org_member(id));
create policy organizations_insert_self
  on public.organizations for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy organizations_update_admin
  on public.organizations for update to authenticated
  using (public.is_org_admin(id)) with check (public.is_org_admin(id));
create policy organizations_delete_owner
  on public.organizations for delete to authenticated
  using (created_by = (select auth.uid()));

drop policy if exists organization_members_select_self_or_admin on public.organization_members;
create policy organization_members_select_self_or_admin
  on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_org_admin(organization_id));
drop policy if exists organization_members_insert_owner_or_admin on public.organization_members;
create policy organization_members_insert_owner_or_admin
  on public.organization_members for insert to authenticated
  with check (
    (user_id = (select auth.uid()) and role = 'owner' and exists (
      select 1 from public.organizations o where o.id = organization_id and o.created_by = (select auth.uid())
    ))
    or (role <> 'owner' and public.is_org_admin(organization_id))
  );
drop policy if exists organization_members_update_admin on public.organization_members;
create policy organization_members_update_admin
  on public.organization_members for update to authenticated
  using (public.is_org_admin(organization_id) and role <> 'owner')
  with check (public.is_org_admin(organization_id) and role <> 'owner');
drop policy if exists organization_members_delete_admin on public.organization_members;
create policy organization_members_delete_admin
  on public.organization_members for delete to authenticated
  using (public.is_org_admin(organization_id) and role <> 'owner');

create policy work_schedules_select_member
  on public.work_schedules for select to authenticated
  using (public.is_org_member(organization_id));
create policy work_schedules_insert_admin
  on public.work_schedules for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy work_schedules_update_admin
  on public.work_schedules for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));
create policy work_schedules_delete_admin
  on public.work_schedules for delete to authenticated
  using (public.is_org_admin(organization_id));

create policy employees_select_member
  on public.employees for select to authenticated
  using (public.is_org_member(organization_id));
create policy employees_insert_admin
  on public.employees for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy employees_update_admin
  on public.employees for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));
create policy employees_delete_admin
  on public.employees for delete to authenticated
  using (public.is_org_admin(organization_id));

create policy clock_entries_select_member
  on public.clock_entries for select to authenticated
  using (public.is_org_member(organization_id));
create policy clock_entries_insert_admin
  on public.clock_entries for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy clock_entries_update_admin
  on public.clock_entries for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));
create policy clock_entries_delete_admin
  on public.clock_entries for delete to authenticated
  using (public.is_org_admin(organization_id));

create policy payrolls_select_member
  on public.payrolls for select to authenticated
  using (public.is_org_member(organization_id));
create policy payrolls_insert_admin
  on public.payrolls for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy payrolls_update_admin
  on public.payrolls for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));
create policy payrolls_delete_admin
  on public.payrolls for delete to authenticated
  using (public.is_org_admin(organization_id));

create policy payroll_items_select_member
  on public.payroll_items for select to authenticated
  using (public.is_org_member(organization_id));
create policy payroll_items_insert_admin
  on public.payroll_items for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy payroll_items_update_admin
  on public.payroll_items for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));
create policy payroll_items_delete_admin
  on public.payroll_items for delete to authenticated
  using (public.is_org_admin(organization_id));
;
