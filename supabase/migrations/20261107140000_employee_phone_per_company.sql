-- The same person can work for several companies. Only duplicates within one
-- company are rejected, including Mexican local / +52 / legacy +52 1 variants.
create function public.normalize_employee_phone(raw_phone text) returns text language sql immutable strict set search_path=pg_catalog as $$
 select case when digits ~ '^521[0-9]{10}$' then '52'||right(digits,10)
 when digits ~ '^[0-9]{10}$' or digits ~ '^1[0-9]{10}$' then '52'||right(digits,10)
 else digits end from (select regexp_replace(raw_phone,'[^0-9]','','g') as digits) n
$$;
revoke all on function public.normalize_employee_phone(text) from public,anon;
grant execute on function public.normalize_employee_phone(text) to authenticated,service_role;
alter table public.employees add column phone_key text generated always as (public.normalize_employee_phone(phone)) stored;
alter table public.employees drop constraint employees_phone_key;
create unique index employees_company_phone_unique on public.employees(organization_id,phone_key) where organization_id is not null;
create unique index employees_unassigned_phone_unique on public.employees(phone_key) where organization_id is null;
create index employees_phone_lookup on public.employees(phone_key);

alter table public.organizations add column whatsapp_code text not null default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
alter table public.organizations add constraint organizations_whatsapp_code_unique unique(whatsapp_code);
alter table public.organizations add constraint organizations_whatsapp_code_format check(whatsapp_code ~ '^[A-F0-9]{8}$');
create function public.protect_whatsapp_company_code() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if new.whatsapp_code is distinct from old.whatsapp_code then raise exception 'El código de empresa para WhatsApp no se puede cambiar.'; end if;
 return new;
end $$;
create trigger protect_whatsapp_company_code before update of whatsapp_code on public.organizations for each row execute function public.protect_whatsapp_company_code();
revoke all on function public.protect_whatsapp_company_code() from public,anon,authenticated;

-- A prompt without a selected company is global to the verified provider event,
-- not arbitrarily attributed to the first company in a lookup result.
alter table public.whatsapp_help_receipts alter column organization_id drop not null;
alter table public.whatsapp_help_receipts alter column employee_id drop not null;
alter table public.whatsapp_help_receipts add constraint whatsapp_help_scope_pair check((organization_id is null)=(employee_id is null));

create function public.resolve_whatsapp_employee(phone_input text, company_code text default null) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare matches integer; employee jsonb; choices jsonb;
begin
 select count(*) into matches from public.employees e where e.phone_key=public.normalize_employee_phone(phone_input) and e.active and e.organization_id is not null;
 if company_code is not null or matches=1 then
  select jsonb_build_object('id',e.id,'name',e.name,'phone',e.phone,'organization_id',e.organization_id,'active',e.active) into employee
  from public.employees e join public.organizations o on o.id=e.organization_id
  where e.phone_key=public.normalize_employee_phone(phone_input) and e.active and (company_code is null or o.whatsapp_code=upper(company_code)) limit 1;
  if employee is not null then return jsonb_build_object('status','found','employee',employee); end if;
 end if;
 if matches=0 then
  return jsonb_build_object('status',case when exists(select 1 from public.employees e where e.phone_key=public.normalize_employee_phone(phone_input)) then 'inactive' else 'not_found' end);
 end if;
 select jsonb_agg(to_jsonb(c) order by c.name,c.code) into choices from (
  select o.name,o.whatsapp_code as code from public.employees e join public.organizations o on o.id=e.organization_id
  where e.phone_key=public.normalize_employee_phone(phone_input) and e.active order by o.name,o.id limit 10
 ) c;
 return jsonb_build_object('status','choose_company','choices',choices,'total',matches);
end $$;
revoke all on function public.resolve_whatsapp_employee(text,text) from public,anon,authenticated;
grant execute on function public.resolve_whatsapp_employee(text,text) to service_role;
