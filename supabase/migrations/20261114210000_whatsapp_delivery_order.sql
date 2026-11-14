begin;
alter table public.whatsapp_outbound_messages add column provider_status_at timestamptz;
create function public.guard_whatsapp_delivery_status() returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare old_rank integer; new_rank integer;
begin
 if tg_op='INSERT' then return new; end if;
 old_rank:=case old.status when 'accepted' then 0 when 'sent' then 1 when 'failed' then 2 when 'delivered' then 3 when 'read' then 4 else -1 end;
 new_rank:=case new.status when 'accepted' then 0 when 'sent' then 1 when 'failed' then 2 when 'delivered' then 3 when 'read' then 4 else -1 end;
 -- Only preserve delivery fields: acceptance tracking can still enrich the
 -- employee/company metadata when a status callback arrives first.
 if new_rank<old_rank or (old.provider_status_at is not null and new.provider_status_at is not null and new.provider_status_at<old.provider_status_at)
 or (new_rank=old_rank and old.provider_status_at is not null and new.provider_status_at is null) then
  new.status:=old.status;new.errors:=old.errors;new.status_at:=old.status_at;new.provider_status_at:=old.provider_status_at;
 elsif new.status in ('sent','delivered','read') then new.errors:=null;
 end if;
 return new;
end $$;
revoke all on function public.guard_whatsapp_delivery_status() from public,anon,authenticated;
create trigger guard_whatsapp_delivery_status before update on public.whatsapp_outbound_messages for each row execute function public.guard_whatsapp_delivery_status();
notify pgrst,'reload schema';
commit;
