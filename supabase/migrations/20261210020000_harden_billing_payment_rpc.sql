begin;

create or replace function public.apply_billing_payment(payment_id text, contract_id uuid, payment_status text, payment_amount numeric, starts_at timestamptz, ends_at timestamptz, modified_at timestamptz) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if payment_id is null or btrim(payment_id)='' or contract_id is null
   or payment_status is null or payment_status not in ('approved','refunded','charged_back')
   or payment_amount is null or payment_amount<=0
   or not exists(select 1 from public.billing_subscriptions s where s.id=contract_id and s.monthly_amount=payment_amount)
   or starts_at is null or ends_at is null or ends_at<=starts_at
   or ends_at>starts_at+interval '32 days' or modified_at is null then
   raise exception using errcode='22023',message='Datos de pago inválidos.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(contract_id::text,8));
 insert into public.billing_payments values(payment_id,contract_id,payment_status,payment_amount,starts_at,ends_at,modified_at)
 on conflict(provider_payment_id) do update set status=excluded.status,amount=excluded.amount,period_start=excluded.period_start,period_end=excluded.period_end,provider_updated_at=excluded.provider_updated_at
 where public.billing_payments.subscription_id=excluded.subscription_id and public.billing_payments.provider_updated_at<=excluded.provider_updated_at;
 if exists(select 1 from public.billing_payments p join public.billing_subscriptions s on s.id=p.subscription_id where p.provider_payment_id=payment_id and p.status='approved' and p.amount>=s.monthly_amount) then
   update public.billing_accounts set legacy_exempt=false where organization_id=(select organization_id from public.billing_subscriptions where id=contract_id);
 end if;
end $$;

revoke all on function public.apply_billing_payment(text,uuid,text,numeric,timestamptz,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_billing_payment(text,uuid,text,numeric,timestamptz,timestamptz,timestamptz) to service_role;

commit;
