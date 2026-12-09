begin;

alter table public.employees
  add column whatsapp_opt_in_at timestamptz,
  add column whatsapp_opt_in_source text;

alter table public.employees
  add constraint employees_whatsapp_opt_in_source_length
  check (whatsapp_opt_in_source is null or length(btrim(whatsapp_opt_in_source)) between 1 and 200);

create table public.whatsapp_phone_opt_outs (
  phone_key text primary key,
  opted_out_at timestamptz not null,
  provider_message_id text not null unique
);

alter table public.whatsapp_phone_opt_outs enable row level security;
revoke all on public.whatsapp_phone_opt_outs from public, anon, authenticated;
grant select, insert, update, delete on public.whatsapp_phone_opt_outs to service_role;

create table public.whatsapp_consent_events (
  id bigint generated always as identity primary key,
  phone_key text not null,
  organization_id uuid references public.organizations(id) on delete set null,
  employee_id uuid references public.employees(id) on delete set null,
  event_type text not null check (event_type in ('opted_in', 'consent_cleared', 'opted_out')),
  source text not null,
  recorded_by uuid references auth.users(id) on delete set null,
  provider_message_id text unique,
  recorded_at timestamptz not null default now()
);

alter table public.whatsapp_consent_events enable row level security;
revoke all on public.whatsapp_consent_events from public, anon, authenticated;
grant select, insert on public.whatsapp_consent_events to service_role;

create function public.set_whatsapp_employee_consent(
  target_employee uuid,
  target_organization uuid,
  has_consent boolean,
  consent_source text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_phone_key text;
  v_previous_consent timestamptz;
  v_source text := nullif(btrim(consent_source), '');
begin
  if not public.is_org_admin(target_organization) then
    raise exception 'Solo un administrador de la empresa puede registrar el consentimiento.' using errcode = '42501';
  end if;

  if has_consent and (v_source is null or length(v_source) > 200) then
    raise exception 'Indica el origen del consentimiento.' using errcode = '22023';
  end if;

  select phone_key, whatsapp_opt_in_at
  into v_phone_key, v_previous_consent
  from public.employees
  where id = target_employee and organization_id = target_organization;

  if not found then
    raise exception 'No se encontró el empleado en esta empresa.' using errcode = 'P0002';
  end if;

  update public.employees
  set whatsapp_opt_in_at = case when has_consent then now() else null end,
      whatsapp_opt_in_source = case when has_consent then v_source else null end
  where id = target_employee and organization_id = target_organization;

  if has_consent then
    delete from public.whatsapp_phone_opt_outs where phone_key = v_phone_key;
    insert into public.whatsapp_consent_events (
      phone_key, organization_id, employee_id, event_type, source, recorded_by
    ) values (
      v_phone_key, target_organization, target_employee, 'opted_in', v_source, auth.uid()
    );
  elsif v_previous_consent is not null then
    insert into public.whatsapp_consent_events (
      phone_key, organization_id, employee_id, event_type, source, recorded_by
    ) values (
      v_phone_key, target_organization, target_employee, 'consent_cleared', 'admin_form', auth.uid()
    );
  end if;

  return jsonb_build_object('consented', has_consent);
end;
$$;

revoke all on function public.set_whatsapp_employee_consent(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.set_whatsapp_employee_consent(uuid, uuid, boolean, text) to authenticated;

create function public.clear_whatsapp_consent_on_phone_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if public.normalize_employee_phone(new.phone) is distinct from old.phone_key then
    if old.whatsapp_opt_in_at is not null then
      insert into public.whatsapp_consent_events (
        phone_key, organization_id, employee_id, event_type, source
      ) values (
        old.phone_key, old.organization_id, old.id, 'consent_cleared', 'phone_changed'
      );
    end if;
    new.whatsapp_opt_in_at := null;
    new.whatsapp_opt_in_source := null;
  end if;
  return new;
end;
$$;

revoke all on function public.clear_whatsapp_consent_on_phone_change() from public, anon, authenticated;

create trigger clear_whatsapp_consent_on_employee_phone_change
  before update of phone on public.employees
  for each row execute function public.clear_whatsapp_consent_on_phone_change();

create function public.record_whatsapp_phone_opt_out(
  sender_phone text,
  provider_event text,
  event_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_phone_key text := public.normalize_employee_phone(sender_phone);
  v_claimed text;
  v_opted_out_at timestamptz := coalesce(event_at, now());
begin
  if v_phone_key is null or length(v_phone_key) not between 8 and 15
     or provider_event is null or btrim(provider_event) = '' then
    raise exception 'El teléfono y el identificador del evento son obligatorios.' using errcode = '22023';
  end if;

  insert into public.whatsapp_help_receipts (provider_message_id, organization_id, employee_id)
  values (provider_event, null, null)
  on conflict (provider_message_id) do nothing
  returning provider_message_id into v_claimed;

  if v_claimed is null then
    return jsonb_build_object('status', 'duplicate');
  end if;

  insert into public.whatsapp_phone_opt_outs (phone_key, opted_out_at, provider_message_id)
  values (v_phone_key, v_opted_out_at, provider_event)
  on conflict (phone_key) do update
    set opted_out_at = excluded.opted_out_at,
        provider_message_id = excluded.provider_message_id;

  update public.employees
  set whatsapp_opt_in_at = null, whatsapp_opt_in_source = null
  where phone_key = v_phone_key;

  insert into public.whatsapp_consent_events (
    phone_key, event_type, source, provider_message_id, recorded_at
  ) values (
    v_phone_key, 'opted_out', 'whatsapp_keyword', provider_event, v_opted_out_at
  );

  return jsonb_build_object('status', 'recorded');
end;
$$;

revoke all on function public.record_whatsapp_phone_opt_out(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_whatsapp_phone_opt_out(text, text, timestamptz) to service_role;

create or replace function public.resolve_whatsapp_employee(phone_input text, company_code text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  matches integer;
  employee jsonb;
  choices jsonb;
begin
  select count(*) into matches
  from public.employees e
  where e.phone_key = public.normalize_employee_phone(phone_input)
    and e.active and e.organization_id is not null;

  if company_code is not null or matches = 1 then
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'phone', e.phone,
      'organization_id', e.organization_id, 'active', e.active,
      'whatsapp_opt_in_at', e.whatsapp_opt_in_at,
      'whatsapp_opt_in_source', e.whatsapp_opt_in_source
    ) into employee
    from public.employees e
    join public.organizations o on o.id = e.organization_id
    where e.phone_key = public.normalize_employee_phone(phone_input)
      and e.active
      and (company_code is null or o.whatsapp_code = upper(company_code))
    limit 1;

    if employee is not null then
      return jsonb_build_object('status', 'found', 'employee', employee);
    end if;
  end if;

  if matches = 0 then
    return jsonb_build_object(
      'status',
      case when exists (
        select 1 from public.employees e
        where e.phone_key = public.normalize_employee_phone(phone_input)
      ) then 'inactive' else 'not_found' end
    );
  end if;

  select jsonb_agg(to_jsonb(c) order by c.name, c.code)
  into choices
  from (
    select o.name, o.whatsapp_code as code
    from public.employees e
    join public.organizations o on o.id = e.organization_id
    where e.phone_key = public.normalize_employee_phone(phone_input) and e.active
    order by o.name, o.id
    limit 10
  ) c;

  return jsonb_build_object('status', 'choose_company', 'choices', choices, 'total', matches);
end;
$$;

revoke all on function public.resolve_whatsapp_employee(text, text) from public, anon, authenticated;
grant execute on function public.resolve_whatsapp_employee(text, text) to service_role;

notify pgrst, 'reload schema';
commit;
