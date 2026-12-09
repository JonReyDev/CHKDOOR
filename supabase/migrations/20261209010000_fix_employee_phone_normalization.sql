create or replace function public.normalize_employee_phone(raw_phone text) returns text language sql immutable strict set search_path=pg_catalog as $$
 select case
   when digits ~ '^521[0-9]{10}$' then '52'||right(digits,10)
   when digits ~ '^52[0-9]{10}$' then digits
   when digits ~ '^[0-9]{10}$' then '52'||digits
   else digits
 end
 from (select regexp_replace(raw_phone,'[^0-9]','','g') as digits) n
$$;

drop index if exists public.employees_company_phone_unique;
drop index if exists public.employees_unassigned_phone_unique;
drop index if exists public.employees_phone_lookup;
alter table public.employees drop column phone_key;
alter table public.employees add column phone_key text generated always as (public.normalize_employee_phone(phone)) stored;

create unique index employees_company_phone_unique on public.employees(organization_id,phone_key) where organization_id is not null;
create unique index employees_unassigned_phone_unique on public.employees(phone_key) where organization_id is null;
create index employees_phone_lookup on public.employees(phone_key);
