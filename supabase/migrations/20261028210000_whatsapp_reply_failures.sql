-- Store safe failure codes even when Meta never accepts an outbound message.
create table public.whatsapp_reply_failures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  provider_message_id text not null,
  action text not null,
  error_kind text not null,
  error_code integer,
  error_subcode integer,
  created_at timestamptz not null default now()
);
create index whatsapp_reply_failures_org_created on public.whatsapp_reply_failures(organization_id,created_at desc);
alter table public.whatsapp_reply_failures enable row level security;
revoke all on public.whatsapp_reply_failures from public,anon,authenticated;
grant select on public.whatsapp_reply_failures to authenticated;
grant select,insert on public.whatsapp_reply_failures to service_role;
create policy whatsapp_reply_failures_admin_read on public.whatsapp_reply_failures
  for select to authenticated using (public.is_org_admin(organization_id));
