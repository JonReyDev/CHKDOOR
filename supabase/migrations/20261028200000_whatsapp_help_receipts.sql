-- Claim unknown inbound text once so Meta retries cannot generate repeated help replies.
create table public.whatsapp_help_receipts (
  provider_message_id text primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.whatsapp_help_receipts enable row level security;
revoke all on public.whatsapp_help_receipts from public, anon, authenticated;
grant select, insert on public.whatsapp_help_receipts to service_role;
