begin;

-- Registro Electrónico de la Jornada Laboral (DOF 16/12/2026, nota 5807804),
-- Disposición Sexta: la persona trabajadora puede consultar sus registros y
-- solicitar aclaración o corrección dentro de los 15 días siguientes a la
-- marcación. El canal es WhatsApp, reusando la identificación individual por
-- número ya existente; no se reabren cuentas de trabajador en la aplicación.
-- La solicitud nunca edita ni borra el registro original: si el administrador
-- la aprueba, se anexa una corrección trazable que sustituye o anula al
-- original (infraestructura de 20261024210000).

create table public.worker_record_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  employee_id uuid not null,
  clock_entry_id uuid not null references public.clock_entries(id) on delete restrict,
  kind text not null check (kind in ('clarification','correction')),
  requested_action text not null check (requested_action in ('clarification','replace','void')),
  requested_type text check (requested_type in ('in','out','break_start','break_end')),
  requested_timestamp timestamptz,
  reason text not null check (length(trim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  provider_message_id text not null unique,
  requested_at timestamptz not null,
  deadline_at timestamptz not null,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  resolution_note text,
  correction_entry_id uuid references public.clock_entries(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (employee_id, organization_id) references public.employees(id, organization_id),
  check ((kind = 'clarification') = (requested_action = 'clarification')),
  check (requested_action <> 'replace' or (requested_type is not null and requested_timestamp is not null)),
  check (requested_at <= deadline_at),
  check ((status = 'pending') = (reviewed_at is null)),
  check (status <> 'rejected' or length(trim(coalesce(resolution_note,''))) >= 3)
);
create index worker_record_requests_org_status_idx
  on public.worker_record_requests(organization_id, status, created_at desc);
create index worker_record_requests_employee_idx
  on public.worker_record_requests(employee_id, created_at desc);

create table public.whatsapp_record_request_drafts (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sender_phone text not null,
  kind text not null check (kind in ('clarification','correction')),
  step text not null check (step in ('entry','change','reason','completed','cancelled')),
  entry_ids uuid[] not null default '{}',
  clock_entry_id uuid references public.clock_entries(id) on delete restrict,
  requested_action text check (requested_action in ('clarification','replace','void')),
  requested_type text check (requested_type in ('in','out','break_start','break_end')),
  requested_timestamp timestamptz,
  last_event_at timestamptz not null,
  expires_at timestamptz not null
);

alter table public.worker_record_requests enable row level security;
alter table public.whatsapp_record_request_drafts enable row level security;
create policy worker_record_requests_read on public.worker_record_requests
  for select to authenticated using (public.is_org_admin(organization_id));
grant select on public.worker_record_requests to authenticated;
revoke all on public.worker_record_requests from anon;
revoke all on public.whatsapp_record_request_drafts from public, anon, authenticated;

create trigger audit_worker_record_requests
  after insert or update on public.worker_record_requests
  for each row execute function public.audit_journey_change();

-- Solo el receptor firmado de Meta (service_role) puede llamar esta función.
-- Un mensaje entrante nunca aprueba, edita ni anula una marcación: solo
-- consulta registros propios o deja una solicitud pendiente para el admin.
create function public.whatsapp_worker_records(
  target_employee uuid, sender_phone text, provider_event text,
  event_at timestamptz, message_body text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  emp public.employees; zone text; draft public.whatsapp_record_request_drafts;
  text_value text; payload text; is_records boolean; is_start boolean;
  start_kind text; valid_draft boolean; entries jsonb; ids uuid[];
  chosen public.clock_entries; parts text[]; req_date date; req_time time;
  req_type text; req_action text; req_ts timestamptz; request_id uuid;
begin
  if provider_event is null or length(provider_event) not between 1 and 500
     or event_at is null or message_body is null or length(message_body) > 1000 then
    raise exception 'Evento inválido';
  end if;
  select * into emp from public.employees
   where id = target_employee and active and organization_id is not null
     and phone_key = public.normalize_employee_phone(sender_phone);
  if not found then return '{"status":"unavailable"}'::jsonb; end if;
  select time_zone into zone from public.organizations where id = emp.organization_id;
  zone := coalesce(zone, 'America/Mexico_City');
  perform pg_advisory_xact_lock(hashtextextended(emp.organization_id::text, 1));
  perform pg_advisory_xact_lock(hashtextextended(emp.id::text, 12));
  if exists (select 1 from public.whatsapp_help_receipts where provider_message_id = provider_event) then
    return '{"status":"duplicate"}'::jsonb;
  end if;
  text_value := regexp_replace(lower(trim(message_body)), '[.!?¿¡]+$', '', 'g');
  text_value := regexp_replace(text_value, '[[:space:]]+', ' ', 'g');
  text_value := translate(text_value, 'áéíóúüñ', 'aeiouun');
  is_records := text_value ~ '^(mis registros|consultar( mis)? registros|mi jornada)($| )';
  is_start := text_value ~ '^(corregir|correccion|aclarar|aclaracion)($| )';
  start_kind := case when text_value ~ '^(aclarar|aclaracion)' then 'clarification' else 'correction' end;
  select * into draft from public.whatsapp_record_request_drafts where employee_id = emp.id;
  valid_draft := found and draft.organization_id = emp.organization_id
    and draft.sender_phone = emp.phone_key and draft.expires_at > now()
    and draft.step in ('entry','change','reason');
  if not is_records and not is_start and text_value <> 'cancelar' and not valid_draft then
    return '{"status":"unhandled"}'::jsonb;
  end if;
  if text_value = 'cancelar' and not valid_draft then
    return '{"status":"unhandled"}'::jsonb;
  end if;
  -- Reclamar el evento y mutar estado en la misma transacción: un reintento de
  -- Meta no duplica la solicitud ni manda una segunda respuesta.
  insert into public.whatsapp_help_receipts(provider_message_id, organization_id, employee_id)
  values (provider_event, emp.organization_id, emp.id) on conflict do nothing;
  if not found then return '{"status":"duplicate"}'::jsonb; end if;
  if valid_draft and event_at < draft.last_event_at then
    return '{"status":"stale"}'::jsonb;
  end if;

  if text_value = 'cancelar' then
    update public.whatsapp_record_request_drafts
       set step = 'cancelled', last_event_at = event_at where employee_id = emp.id;
    return '{"status":"cancelled"}'::jsonb;
  end if;

  if is_records then
    payload := trim(regexp_replace(text_value, '^(mis registros|consultar( mis)? registros|mi jornada)', ''));
    if payload <> '' then
      req_date := public.parse_whatsapp_date(payload);
      if req_date is null then return '{"status":"invalid"}'::jsonb; end if;
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', e.id, 'type', e.type, 'timestamp', e.timestamp,
               'source', e.source, 'corrected', e.correction_of_entry_id is not null)
             order by e.timestamp, e.id), '[]'::jsonb)
        into entries
        from public.effective_clock_entries e
       where e.employee_id = emp.id and e.organization_id = emp.organization_id
         and not e.is_demo
         and e.timestamp >= (req_date::timestamp at time zone zone)
         and e.timestamp < ((req_date + 1)::timestamp at time zone zone);
      return jsonb_build_object('status','records','time_zone',zone,'date',req_date,'entries',entries);
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id, 'type', e.type, 'timestamp', e.timestamp,
             'source', e.source, 'corrected', e.correction_of_entry_id is not null)
           order by e.timestamp desc, e.id desc), '[]'::jsonb)
      into entries
      from (select * from public.effective_clock_entries
             where employee_id = emp.id and organization_id = emp.organization_id
               and not is_demo and timestamp >= event_at - interval '15 days'
               and timestamp <= event_at
             order by timestamp desc, id desc limit 30) e;
    return jsonb_build_object('status','records','time_zone',zone,'entries',entries);
  end if;

  if is_start then
    select coalesce(array_agg(e.id order by e.timestamp desc, e.id desc), '{}'::uuid[]),
           coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id, 'type', e.type, 'timestamp', e.timestamp,
             'source', e.source, 'corrected', e.correction_of_entry_id is not null)
           order by e.timestamp desc, e.id desc), '[]'::jsonb)
      into ids, entries
      from (select * from public.effective_clock_entries
             where employee_id = emp.id and organization_id = emp.organization_id
               and not is_demo and timestamp >= event_at - interval '15 days'
               and timestamp <= event_at
             order by timestamp desc, id desc limit 20) e;
    if coalesce(array_length(ids, 1), 0) = 0 then
      return jsonb_build_object('status','no_entries','time_zone',zone);
    end if;
    insert into public.whatsapp_record_request_drafts(
      employee_id, organization_id, sender_phone, kind, step, entry_ids,
      clock_entry_id, requested_action, requested_type, requested_timestamp,
      last_event_at, expires_at)
    values (emp.id, emp.organization_id, emp.phone_key, start_kind, 'entry', ids,
            null, null, null, null, event_at, now() + interval '30 minutes')
    on conflict (employee_id) do update set
      organization_id = excluded.organization_id, sender_phone = excluded.sender_phone,
      kind = excluded.kind, step = 'entry', entry_ids = excluded.entry_ids,
      clock_entry_id = null, requested_action = null, requested_type = null,
      requested_timestamp = null, last_event_at = excluded.last_event_at,
      expires_at = excluded.expires_at;
    return jsonb_build_object('status','ask_entry','kind',start_kind,'time_zone',zone,'entries',entries);
  end if;

  -- Respuestas del borrador en curso.
  if draft.step = 'entry' then
    if text_value !~ '^[0-9]{1,2}$'
       or text_value::integer not between 1 and coalesce(array_length(draft.entry_ids,1),0) then
      return '{"status":"invalid"}'::jsonb;
    end if;
    select * into chosen from public.effective_clock_entries
     where id = draft.entry_ids[text_value::integer]
       and employee_id = emp.id and organization_id = emp.organization_id and not is_demo;
    if not found or event_at > chosen.timestamp + interval '15 days' then
      update public.whatsapp_record_request_drafts
         set step = 'cancelled', last_event_at = event_at where employee_id = emp.id;
      return '{"status":"expired_window"}'::jsonb;
    end if;
    update public.whatsapp_record_request_drafts set
      clock_entry_id = chosen.id,
      step = case when draft.kind = 'clarification' then 'reason' else 'change' end,
      requested_action = case when draft.kind = 'clarification' then 'clarification' else null end,
      last_event_at = event_at, expires_at = now() + interval '30 minutes'
     where employee_id = emp.id;
    return jsonb_build_object('status',
      case when draft.kind = 'clarification' then 'ask_reason' else 'ask_change' end,
      'kind', draft.kind, 'time_zone', zone,
      'entry', jsonb_build_object('id', chosen.id, 'type', chosen.type, 'timestamp', chosen.timestamp));
  end if;

  if draft.step = 'change' then
    select * into chosen from public.effective_clock_entries
     where id = draft.clock_entry_id and employee_id = emp.id
       and organization_id = emp.organization_id and not is_demo;
    if not found or event_at > chosen.timestamp + interval '15 days' then
      update public.whatsapp_record_request_drafts
         set step = 'cancelled', last_event_at = event_at where employee_id = emp.id;
      return '{"status":"expired_window"}'::jsonb;
    end if;
    if text_value = 'anular' then
      req_action := 'void'; req_type := null; req_ts := null;
    else
      parts := regexp_match(text_value,
        '^(?:(entrada|salida|pausa|reanudar|inicio de pausa|fin de pausa) )?([0-9]{1,2}/[0-9]{1,2}/[0-9]{4}|[0-9]{4}-[0-9]{2}-[0-9]{2}) ([0-9]{1,2}:[0-9]{2})$');
      if parts is null then return '{"status":"invalid"}'::jsonb; end if;
      req_date := public.parse_whatsapp_date(parts[2]);
      begin req_time := parts[3]::time; exception when others then req_time := null; end;
      if req_date is null or req_time is null then return '{"status":"invalid"}'::jsonb; end if;
      req_action := 'replace';
      req_type := case parts[1]
        when 'entrada' then 'in' when 'salida' then 'out'
        when 'pausa' then 'break_start' when 'inicio de pausa' then 'break_start'
        when 'reanudar' then 'break_end' when 'fin de pausa' then 'break_end'
        else chosen.type end;
      req_ts := (req_date + req_time) at time zone zone;
      if req_ts > event_at + interval '1 day' then return '{"status":"invalid"}'::jsonb; end if;
    end if;
    update public.whatsapp_record_request_drafts set
      step = 'reason', requested_action = req_action, requested_type = req_type,
      requested_timestamp = req_ts, last_event_at = event_at,
      expires_at = now() + interval '30 minutes'
     where employee_id = emp.id;
    return jsonb_build_object('status','ask_reason','kind',draft.kind,'time_zone',zone,
      'entry', jsonb_build_object('id', chosen.id, 'type', chosen.type, 'timestamp', chosen.timestamp),
      'requested_action', req_action, 'requested_type', req_type, 'requested_timestamp', req_ts);
  end if;

  if draft.step = 'reason' then
    if length(trim(message_body)) < 3 then return '{"status":"invalid"}'::jsonb; end if;
    select * into chosen from public.effective_clock_entries
     where id = draft.clock_entry_id and employee_id = emp.id
       and organization_id = emp.organization_id and not is_demo;
    if not found or event_at > chosen.timestamp + interval '15 days' then
      update public.whatsapp_record_request_drafts
         set step = 'cancelled', last_event_at = event_at where employee_id = emp.id;
      return '{"status":"expired_window"}'::jsonb;
    end if;
    insert into public.worker_record_requests(
      organization_id, employee_id, clock_entry_id, kind, requested_action,
      requested_type, requested_timestamp, reason, provider_message_id,
      requested_at, deadline_at)
    values (emp.organization_id, emp.id, chosen.id, draft.kind,
            coalesce(draft.requested_action, 'clarification'),
            draft.requested_type, draft.requested_timestamp,
            left(trim(message_body), 1000), provider_event, event_at,
            chosen.timestamp + interval '15 days')
    returning id into request_id;
    update public.whatsapp_record_request_drafts
       set step = 'completed', last_event_at = event_at where employee_id = emp.id;
    return jsonb_build_object('status','submitted','kind',draft.kind,
      'request_id', request_id, 'time_zone', zone,
      'entry', jsonb_build_object('id', chosen.id, 'type', chosen.type, 'timestamp', chosen.timestamp));
  end if;

  return '{"status":"unhandled"}'::jsonb;
end $$;
revoke all on function public.whatsapp_worker_records(uuid,text,text,timestamptz,text)
  from public, anon, authenticated;
grant execute on function public.whatsapp_worker_records(uuid,text,text,timestamptz,text)
  to service_role;

-- Solo un administrador de la empresa decide. Aprobar una corrección anexa un
-- registro nuevo que sustituye o anula al original; el original se conserva.
create function public.review_worker_record_request(
  target_request uuid, decision text, resolution text default ''
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  req public.worker_record_requests; original public.clock_entries;
  correction_id uuid; note text := left(trim(coalesce(resolution, '')), 1000);
begin
  select * into req from public.worker_record_requests where id = target_request;
  if req.id is null or auth.uid() is null or not public.is_org_admin(req.organization_id) then
    raise exception using errcode = '42501', message = 'No se pudo acceder a la solicitud.';
  end if;
  if decision is null or decision not in ('approved','rejected') then
    raise exception 'Decisión inválida';
  end if;
  if decision = 'rejected' and length(note) < 3 then
    raise exception 'Indica el motivo del rechazo';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(req.organization_id::text, 1));
  perform pg_advisory_xact_lock(hashtextextended(req.employee_id::text, 0));
  select * into req from public.worker_record_requests where id = target_request for update;
  if req.status <> 'pending' then
    raise exception 'La solicitud ya fue revisada. Actualiza la pantalla.';
  end if;
  if decision = 'approved' and req.kind = 'correction' then
    select * into original from public.clock_entries where id = req.clock_entry_id;
    if original.id is null or original.employee_id <> req.employee_id
       or original.organization_id <> req.organization_id then
      raise exception 'Registro original no válido para esta empresa y empleado';
    end if;
    if exists (select 1 from public.clock_entries where correction_of_entry_id = original.id) then
      raise exception 'El registro ya fue corregido; actualiza la vista';
    end if;
    insert into public.clock_entries(
      organization_id, employee_id, type, timestamp, source, raw_message,
      correction_of_entry_id, correction_action, correction_note, break_paid, is_demo)
    values (req.organization_id, req.employee_id,
            coalesce(req.requested_type, original.type),
            coalesce(req.requested_timestamp, original.timestamp),
            'manual', '[Solicitud de corrección del trabajador por WhatsApp]',
            original.id, req.requested_action,
            'Corrección solicitada por la persona trabajadora por WhatsApp. Motivo: '
              || req.reason
              || case when length(note) >= 3 then '. Resolución del administrador: ' || note else '' end,
            original.break_paid, false)
    returning id into correction_id;
  end if;
  update public.worker_record_requests set
    status = decision, reviewed_by = auth.uid(), reviewed_at = now(),
    resolution_note = nullif(note, ''), correction_entry_id = correction_id
   where id = req.id;
  return jsonb_build_object('status', decision, 'request_id', req.id,
                            'correction_entry_id', correction_id);
end $$;
revoke all on function public.review_worker_record_request(uuid,text,text) from public, anon;
grant execute on function public.review_worker_record_request(uuid,text,text) to authenticated;

comment on table public.worker_record_requests is
  'Solicitudes de aclaración/corrección de la persona trabajadora (DOF 16/12/2026, Disposición Sexta, plazo de 15 días desde la marcación). Aprobar anexa una corrección; el registro original nunca se borra.';
comment on function public.whatsapp_worker_records(uuid,text,text,timestamptz,text) is
  'Consulta de registros propios y captura de solicitudes por WhatsApp. Solo service_role (webhook firmado de Meta).';

notify pgrst, 'reload schema';
commit;
