begin;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table if not exists public.daily_report_email_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  recipient_email text not null check (recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  send_hour smallint not null default 18 check (send_hour between 0 and 23),
  enabled boolean not null default false,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.daily_report_email_settings enable row level security;
grant select,insert,update,delete on public.daily_report_email_settings to authenticated;
create policy daily_report_email_settings_select_admin on public.daily_report_email_settings
  for select to authenticated using (public.is_org_admin(organization_id));
create policy daily_report_email_settings_insert_admin on public.daily_report_email_settings
  for insert to authenticated with check (public.is_org_admin(organization_id) and updated_by=auth.uid());
create policy daily_report_email_settings_update_admin on public.daily_report_email_settings
  for update to authenticated using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id) and updated_by=auth.uid());
create policy daily_report_email_settings_delete_admin on public.daily_report_email_settings
  for delete to authenticated using (public.is_org_admin(organization_id));

create table if not exists public.daily_report_email_deliveries (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  report_date date not null,
  recipient_email text not null,
  status text not null check (status in ('sending','sent','failed')),
  provider_id text,
  error_message text,
  created_at timestamptz not null default now(),
  unique (organization_id, report_date)
);
alter table public.daily_report_email_deliveries enable row level security;
grant select on public.daily_report_email_deliveries to authenticated;
create policy daily_report_email_deliveries_select_admin on public.daily_report_email_deliveries
  for select to authenticated using (public.is_org_admin(organization_id));
revoke insert,update,delete on public.daily_report_email_deliveries from authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname='chkdor-daily-report-email') then
    perform cron.unschedule('chkdor-daily-report-email');
  end if;
  perform cron.schedule(
    'chkdor-daily-report-email',
    '0 * * * *',
    $job$
      select case
        when exists (select 1 from vault.decrypted_secrets where name='chkdor_project_url')
          and exists (select 1 from vault.decrypted_secrets where name='chkdor_secret_key')
        then net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name='chkdor_project_url' limit 1) || '/functions/v1/daily-report-email',
          headers := jsonb_build_object(
            'Content-Type','application/json',
            'apikey',(select decrypted_secret from vault.decrypted_secrets where name='chkdor_secret_key' limit 1)
          ),
          body := '{}'::jsonb
        )
        else null
      end;
    $job$
  );
end $$;

notify pgrst,'reload schema';
commit;
