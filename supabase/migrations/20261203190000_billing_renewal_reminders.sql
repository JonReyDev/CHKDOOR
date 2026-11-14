create table if not exists public.billing_renewal_notices (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.billing_subscriptions(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_end timestamptz not null,
  recipient_email text not null,
  status text not null default 'sending' check (status in ('sending','sent','failed')),
  attempts integer not null default 1 check (attempts > 0),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (subscription_id, period_end)
);

alter table public.billing_renewal_notices enable row level security;
revoke all on public.billing_renewal_notices from public, anon, authenticated;
grant all on public.billing_renewal_notices to service_role;

notify pgrst, 'reload schema';
