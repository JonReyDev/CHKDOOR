begin;
-- Initial company signup is itself the subscription request. Keep the handoff
-- in the same transaction, rather than requiring a second customer action.
create function public.create_registration_spei_request() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.status='pending' and new.plan_id in ('basico','empresa') then
  insert into public.billing_spei_requests(organization_id,plan_id,seats,monthly_amount,requested_by,created_at)
  select new.organization_id,new.plan_id,new.employee_count,(case new.plan_id when 'basico' then 29 else 45 end)*new.employee_count,o.created_by,new.created_at
  from public.organizations o where o.id=new.organization_id;
 end if;
 return new;
end $$;
revoke all on function public.create_registration_spei_request() from public,anon,authenticated;
create trigger registration_spei_request after insert on public.organization_registrations for each row execute function public.create_registration_spei_request();
-- Recover requests already sent through signup. Do not duplicate later SPEI
-- requests, migrate paid companies, authorize payments, or activate access.
insert into public.billing_spei_requests(organization_id,plan_id,seats,monthly_amount,requested_by,created_at)
select r.organization_id,r.plan_id,r.employee_count,(case r.plan_id when 'basico' then 29 else 45 end)*r.employee_count,o.created_by,r.created_at
from public.organization_registrations r join public.organizations o on o.id=r.organization_id
where r.status='pending' and r.plan_id in ('basico','empresa')
 and not exists(select 1 from public.billing_spei_requests s where s.organization_id=r.organization_id)
 and not exists(select 1 from public.billing_subscriptions s join public.billing_payments p on p.subscription_id=s.id where s.organization_id=r.organization_id and p.status='approved');
notify pgrst,'reload schema';
commit;
