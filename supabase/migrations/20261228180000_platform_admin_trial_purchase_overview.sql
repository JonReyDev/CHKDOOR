begin;

create or replace function public.platform_companies(
  search_text text default '',
  access_filter text default '',
  page_number integer default 0
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  perform public.require_platform_admin();
  if page_number is null or page_number<0 or page_number>100000 then raise exception 'Página inválida'; end if;
  if access_filter not in ('','paid','trial','trial_expired','manual','legacy','unpaid','suspended') then raise exception 'Filtro inválido'; end if;

  with companies as (
    select o.id,o.name,o.time_zone,o.created_at,o.archived_at,
      u.email as owner_email,r.contact_email,r.plan_id as requested_plan,r.status as registration_status,
      (select count(*) from public.employees e where e.organization_id=o.id and e.active) as active_employees,
      public.billing_entitlement(o.id) as entitlement,
      trial_info.trial,
      subscription_info.latest_subscription,
      payment_info.latest_payment
    from public.organizations o
    join auth.users u on u.id=o.created_by
    left join public.organization_registrations r on r.organization_id=o.id
    left join lateral (
      select jsonb_build_object('starts_at',t.starts_at,'ends_at',t.ends_at) as trial
      from public.billing_trials t where t.organization_id=o.id
    ) trial_info on true
    left join lateral (
      select s.id,
        jsonb_build_object('status',s.status,'payment_method',s.payment_method,'created_at',s.created_at,'monthly_amount',s.monthly_amount) as latest_subscription
      from public.billing_subscriptions s where s.organization_id=o.id
      order by s.created_at desc,s.id desc limit 1
    ) subscription_info on true
    left join lateral (
      select jsonb_build_object('status',p.status,'amount',p.amount,'period_end',p.period_end,'provider_updated_at',p.provider_updated_at) as latest_payment
      from public.billing_payments p where p.subscription_id=subscription_info.id
      order by p.provider_updated_at desc,p.provider_payment_id desc limit 1
    ) payment_info on true
  ), filtered as (
    select * from companies
    where (coalesce(search_text,'')='' or name ilike '%'||left(search_text,120)||'%' or owner_email ilike '%'||left(search_text,120)||'%' or contact_email ilike '%'||left(search_text,120)||'%')
      and (access_filter='' or entitlement->>'status'=access_filter)
  )
  select jsonb_build_object(
    'total',(select count(*) from filtered),
    'summary',jsonb_build_object(
      'companies',(select count(*) from companies),
      'employees',(select coalesce(sum(active_employees),0) from companies),
      'paid',(select count(distinct s.organization_id) from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id where p.status='approved' and p.amount>=s.monthly_amount and p.period_start<=now() and p.period_end>now()),
      'trialing',(select count(*) from companies where entitlement->>'status'='trial'),
      'converted',(select count(*) from companies where latest_payment->>'status'='approved'),
      'suspended',(select count(*) from companies where entitlement->>'status'='suspended')
    ),
    'companies',coalesce((select jsonb_agg(to_jsonb(page) order by page.created_at desc,page.id) from (select * from filtered order by created_at desc,id limit 25 offset page_number*25) page),'[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function public.platform_companies(text,text,integer) from public,anon;
grant execute on function public.platform_companies(text,text,integer) to authenticated;

notify pgrst,'reload schema';
commit;
