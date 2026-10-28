begin;

create table if not exists public.whatsapp_outbound_messages (
  message_id text primary key,
  organization_id uuid references public.organizations(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  recipient text,
  action text,
  status text not null default 'accepted',
  errors jsonb,
  accepted_at timestamptz,
  status_at timestamptz not null default now()
);

create index if not exists idx_whatsapp_outbound_messages_org_employee
  on public.whatsapp_outbound_messages(organization_id, employee_id, status_at desc);

alter table public.whatsapp_outbound_messages enable row level security;

create policy whatsapp_outbound_messages_admin_read
  on public.whatsapp_outbound_messages for select to authenticated
  using (organization_id is not null and public.is_org_admin(organization_id));

revoke all on public.whatsapp_outbound_messages from anon, authenticated;
grant select on public.whatsapp_outbound_messages to authenticated;
grant select, insert, update on public.whatsapp_outbound_messages to service_role;

notify pgrst, 'reload schema';
commit;
