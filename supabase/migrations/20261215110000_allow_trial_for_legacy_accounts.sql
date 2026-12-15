begin;

-- A trial can replace a grandfathered entitlement when an owner explicitly
-- converts an existing company to the free trial. Paid periods and manual
-- grants retain precedence over the trial.
create or replace function public.billing_entitlement(target_org uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare account public.billing_accounts; result jsonb; trial_row public.billing_trials; registration public.organization_registrations;
begin
  select * into account from public.billing_accounts where organization_id=target_org;
  if not found then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb; end if;
  if account.suspended_at is not null then return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"suspended"}'::jsonb; end if;

  select jsonb_build_object('active',true,'premium',true,'legacy',false,'plan_id',s.plan_id,'seats',s.seats,'paid_until',p.period_end,'status','paid') into result
  from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id
  where s.organization_id=target_org and p.status='approved' and p.amount>=s.monthly_amount
    and p.period_start<=now() and p.period_end>now()
  order by p.period_end desc limit 1;
  if result is not null then return result; end if;

  select jsonb_build_object('active',true,'premium',plan_id in ('empresa','corporativo'),'legacy',false,'manual',true,'plan_id',plan_id,'seats',seats,'paid_until',expires_at,'status','manual') into result
  from public.billing_manual_access where organization_id=target_org and expires_at>now();
  if result is not null then return result; end if;

  select * into trial_row from public.billing_trials where organization_id=target_org;
  if found then
    select * into registration from public.organization_registrations where organization_id=target_org;
    if trial_row.starts_at<=now() and trial_row.ends_at>now() then
      return jsonb_build_object('active',true,'premium',true,'legacy',false,'trial',true,
        'plan_id',coalesce(registration.plan_id,'empresa'),'seats',coalesce(registration.employee_count,1),
        'trial_starts_at',trial_row.starts_at,'trial_ends_at',trial_row.ends_at,'paid_until',trial_row.ends_at,'status','trial');
    end if;
    if trial_row.ends_at<=now() then
      return jsonb_build_object('active',false,'premium',false,'legacy',false,'trial',true,
        'plan_id',coalesce(registration.plan_id,'empresa'),'seats',coalesce(registration.employee_count,1),
        'trial_starts_at',trial_row.starts_at,'trial_ends_at',trial_row.ends_at,'paid_until',trial_row.ends_at,'status','trial_expired');
    end if;
  end if;

  if account.legacy_exempt then return '{"active":true,"premium":true,"legacy":true,"seats":100000,"status":"legacy"}'::jsonb; end if;
  return '{"active":false,"premium":false,"legacy":false,"seats":0,"status":"unpaid"}'::jsonb;
end $$;

notify pgrst,'reload schema';
commit;
