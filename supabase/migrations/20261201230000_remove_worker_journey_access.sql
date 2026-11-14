begin;

create or replace function public.has_billing_premium(target_org uuid) returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select public.is_org_member(target_org)
 and coalesce((public.billing_entitlement(target_org)->>'premium')::boolean,false)
$$;

drop policy if exists journey_reviews_read on public.journey_reviews;
create policy journey_reviews_read on public.journey_reviews for select to authenticated
 using(public.is_org_admin(organization_id));

create or replace function public.journey_bundle(target_employee uuid, target_date date) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare emp public.employees; zone text; payload jsonb; start_day date; end_day date;
begin
  select * into emp from public.employees where id=target_employee;
  if emp.id is null or not public.is_org_admin(emp.organization_id) then raise exception 'Acceso no autorizado'; end if;
  select time_zone into zone from public.organizations where id=emp.organization_id;
  start_day := date_trunc('week',target_date::timestamp)::date - 1;
  end_day := target_date + 2;
  payload := jsonb_build_object('employee_id',emp.id,'date',target_date,'time_zone',zone,'rules_version','mx-2026-v1',
    'entries',coalesce((select jsonb_agg(to_jsonb(e) order by timestamp,id) from public.effective_clock_entries e where e.employee_id=emp.id and not e.is_demo and e.timestamp >= (start_day::timestamp at time zone zone) and e.timestamp < (end_day::timestamp at time zone zone)),'[]'::jsonb),
    'schedules',coalesce((select jsonb_agg(snapshot || jsonb_build_object('effective_from',effective_from,'captured_at',captured_at) order by id) from public.schedule_versions where organization_id=emp.organization_id and effective_from<=target_date),'[]'::jsonb),
    'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by starts_on,id) from public.employee_schedule_assignments a where employee_id=emp.id),'[]'::jsonb));
  return jsonb_build_object('payload',payload,'fingerprint',encode(extensions.digest(payload::text,'sha256'),'hex'),
    'reviews',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from public.journey_reviews r where employee_id=emp.id and work_date=target_date),'[]'::jsonb));
end $$;
revoke all on function public.journey_bundle(uuid,date) from public,anon;
grant execute on function public.journey_bundle(uuid,date) to authenticated;

drop function if exists public.link_worker_account(uuid,text);
drop function if exists public.my_worker_profiles();
drop function if exists public.review_my_journey(uuid,date,text,text,text);
drop table public.worker_accounts;

notify pgrst,'reload schema';
commit;
