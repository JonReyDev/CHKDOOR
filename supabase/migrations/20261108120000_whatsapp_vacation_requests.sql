alter table public.attendance_incidents drop constraint attendance_incidents_source_check;
alter table public.attendance_incidents add constraint attendance_incidents_source_check check(source in ('automatic','manual','whatsapp'));
alter table public.attendance_incidents add column request_message_id text references public.whatsapp_help_receipts(provider_message_id);
alter table public.attendance_incidents add constraint whatsapp_vacation_source check(source<>'whatsapp' or (incident_type='vacation' and request_message_id is not null));
create policy incident_no_client_whatsapp_insert on public.attendance_incidents as restrictive for insert to authenticated with check(source<>'whatsapp');

create table public.whatsapp_vacation_drafts (
 employee_id uuid primary key references public.employees(id) on delete cascade,
 organization_id uuid not null references public.organizations(id) on delete cascade,
 sender_phone text not null,
 step text not null check(step in ('start','end','completed','cancelled')),
 starts_on date,
 last_event_at timestamptz not null,
 expires_at timestamptz not null
);
alter table public.whatsapp_vacation_drafts enable row level security;
revoke all on public.whatsapp_vacation_drafts from public,anon,authenticated;

create function public.parse_whatsapp_date(value text) returns date language plpgsql immutable set search_path=pg_catalog as $$
declare parts text[];
begin
 if value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return value::date; end if;
 parts:=regexp_match(value,'^([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})$');
 if parts is null then return null; end if;
 return make_date(parts[3]::integer,parts[2]::integer,parts[1]::integer);
exception when datetime_field_overflow or invalid_datetime_format then return null;
end $$;

-- Only the signed Meta receiver can call this. An incoming message never
-- approves leave, edits attendance punches, or excuses an absence.
create function public.whatsapp_vacation_request(target_employee uuid, sender_phone text, provider_event text, event_at timestamptz, message_body text) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare emp public.employees; draft public.whatsapp_vacation_drafts; text_value text; payload text; dates text[]; start_day date; end_day date; affected integer; valid_draft boolean; is_command boolean;
begin
 if provider_event is null or length(provider_event) not between 1 and 500 or event_at is null or message_body is null or length(message_body)>1000 then raise exception 'Evento inválido'; end if;
 select * into emp from public.employees where id=target_employee and active and organization_id is not null and phone_key=public.normalize_employee_phone(sender_phone);
 if not found then return '{"status":"unavailable"}'::jsonb; end if;
 perform pg_advisory_xact_lock(hashtextextended(emp.organization_id::text,1));
 perform pg_advisory_xact_lock(hashtextextended(emp.id::text,11));
 if exists(select 1 from public.whatsapp_help_receipts where provider_message_id=provider_event) then return '{"status":"duplicate"}'::jsonb; end if;
 text_value:=regexp_replace(lower(trim(message_body)),'[.!?¿¡]+$','','g');
 text_value:=regexp_replace(text_value,'[[:space:]]+',' ','g');
 is_command:=text_value ~ '^(solicitar )?vacaciones($| )';
 select * into draft from public.whatsapp_vacation_drafts where employee_id=emp.id;
 valid_draft:=found and draft.organization_id=emp.organization_id and draft.sender_phone=emp.phone_key and draft.expires_at>now() and draft.step in ('start','end');
 if not is_command and text_value<>'cancelar' and not valid_draft then return '{"status":"unhandled"}'::jsonb; end if;
 -- Claim and mutate state in the same transaction; a timeout cannot duplicate
 -- the request, move the conversation forward twice, or send a second reply.
 insert into public.whatsapp_help_receipts(provider_message_id,organization_id,employee_id) values(provider_event,emp.organization_id,emp.id) on conflict do nothing;
 if not found then return '{"status":"duplicate"}'::jsonb; end if;
 if draft.organization_id=emp.organization_id and draft.sender_phone=emp.phone_key and draft.last_event_at is not null and event_at<draft.last_event_at then return '{"status":"stale"}'::jsonb; end if;
 if not coalesce((public.billing_entitlement(emp.organization_id)->>'premium')::boolean,false) then return '{"status":"unavailable"}'::jsonb; end if;
 if text_value='cancelar' then
  update public.whatsapp_vacation_drafts set step='cancelled',last_event_at=event_at where employee_id=emp.id;
  return '{"status":"cancelled"}'::jsonb;
 end if;
 payload:=case when is_command then trim(regexp_replace(text_value,'^(solicitar )?vacaciones( del)?','')) else text_value end;
 if is_command and payload='' then
  insert into public.whatsapp_vacation_drafts(employee_id,organization_id,sender_phone,step,starts_on,last_event_at,expires_at)
  values(emp.id,emp.organization_id,emp.phone_key,'start',null,event_at,now()+interval '30 minutes')
  on conflict(employee_id) do update set organization_id=excluded.organization_id,sender_phone=excluded.sender_phone,step='start',starts_on=null,last_event_at=excluded.last_event_at,expires_at=excluded.expires_at;
  return '{"status":"ask_start"}'::jsonb;
 end if;
 dates:=regexp_match(payload,'^([0-9]{1,2}/[0-9]{1,2}/[0-9]{4}|[0-9]{4}-[0-9]{2}-[0-9]{2})(?: (?:al|a|hasta|-) ([0-9]{1,2}/[0-9]{1,2}/[0-9]{4}|[0-9]{4}-[0-9]{2}-[0-9]{2}))?$');
 if dates is null then return '{"status":"invalid_dates"}'::jsonb; end if;
 if dates[2] is not null then
  start_day:=public.parse_whatsapp_date(dates[1]); end_day:=public.parse_whatsapp_date(dates[2]);
 elsif is_command or draft.step='start' then
  start_day:=public.parse_whatsapp_date(dates[1]);
  if start_day is null then return '{"status":"invalid_dates"}'::jsonb; end if;
  insert into public.whatsapp_vacation_drafts(employee_id,organization_id,sender_phone,step,starts_on,last_event_at,expires_at)
  values(emp.id,emp.organization_id,emp.phone_key,'end',start_day,event_at,now()+interval '30 minutes')
  on conflict(employee_id) do update set organization_id=excluded.organization_id,sender_phone=excluded.sender_phone,step='end',starts_on=excluded.starts_on,last_event_at=excluded.last_event_at,expires_at=excluded.expires_at;
  return jsonb_build_object('status','ask_end','starts_on',start_day);
 else
  start_day:=draft.starts_on;end_day:=public.parse_whatsapp_date(dates[1]);
 end if;
 if start_day is null or end_day is null or end_day<start_day or end_day-start_day>365 then return '{"status":"invalid_dates"}'::jsonb; end if;
 if exists(select 1 from public.attendance_incidents where employee_id=emp.id and organization_id=emp.organization_id and incident_date between start_day and end_day and incident_type='vacation') then return '{"status":"conflict"}'::jsonb; end if;
 insert into public.attendance_incidents(organization_id,employee_id,incident_date,incident_type,source,scheduled_at,status,resolution_note,request_message_id)
 select emp.organization_id,emp.id,d::date,'vacation','whatsapp',((d::date+time '12:00') at time zone o.time_zone),'open',format('Solicitada por WhatsApp. Periodo: %s al %s. Pendiente de autorización.',start_day,end_day),provider_event
 from generate_series(start_day::timestamp,end_day::timestamp,interval '1 day') d join public.organizations o on o.id=emp.organization_id;
 get diagnostics affected=row_count;
 insert into public.whatsapp_vacation_drafts(employee_id,organization_id,sender_phone,step,starts_on,last_event_at,expires_at)
 values(emp.id,emp.organization_id,emp.phone_key,'completed',start_day,event_at,now()+interval '30 minutes')
 on conflict(employee_id) do update set organization_id=excluded.organization_id,sender_phone=excluded.sender_phone,step='completed',starts_on=excluded.starts_on,last_event_at=excluded.last_event_at,expires_at=excluded.expires_at;
 return jsonb_build_object('status','submitted','starts_on',start_day,'ends_on',end_day,'days',affected);
end $$;
revoke all on function public.parse_whatsapp_date(text),public.whatsapp_vacation_request(uuid,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.whatsapp_vacation_request(uuid,text,text,timestamptz,text) to service_role;

-- Review the whole submitted period atomically, under the same company lock
-- used by detection. Only an administrator of this company may decide.
create function public.review_whatsapp_vacation_request(request_id text, decision text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare org uuid;
begin
 select organization_id into org from public.attendance_incidents where source='whatsapp' and request_message_id=request_id limit 1;
 if org is null or auth.uid() is null or not public.is_org_admin(org) then raise exception using errcode='42501',message='No se pudo acceder a la solicitud.'; end if;
 perform public.require_premium_billing_for_org(org);
 if decision is null or decision not in ('approved','rejected') then raise exception 'Decisión inválida'; end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text,1));
 perform 1 from public.attendance_incidents where organization_id=org and source='whatsapp' and request_message_id=request_id for update;
 if exists(select 1 from public.attendance_incidents where organization_id=org and source='whatsapp' and request_message_id=request_id and status<>'open') then raise exception 'La solicitud ya fue revisada. Actualiza la pantalla.'; end if;
 update public.attendance_incidents set status=case when decision='approved' then 'excused' else 'resolved' end,
 resolution_note=case when decision='rejected' then 'Rechazada: '||coalesce(resolution_note,'') else resolution_note end,resolved_by=auth.uid(),resolved_at=now()
 where organization_id=org and source='whatsapp' and request_message_id=request_id;
 if decision='approved' then
  update public.attendance_incidents a set status='excused',resolution_note='Cubierta por vacaciones aprobadas.',resolved_by=auth.uid(),resolved_at=now()
  where a.organization_id=org and a.incident_type='missing_check_in' and a.status='open' and exists(
   select 1 from public.attendance_incidents v where v.organization_id=org and v.employee_id=a.employee_id and v.incident_date=a.incident_date and v.source='whatsapp' and v.request_message_id=request_id
  );
  update public.incident_notification_jobs j set state='cancelled' where j.organization_id=org and j.state='pending'
   and exists(select 1 from public.attendance_incidents a where a.id=j.incident_id and a.status<>'open');
 end if;
end $$;
revoke all on function public.review_whatsapp_vacation_request(text,text) from public,anon;
grant execute on function public.review_whatsapp_vacation_request(text,text) to authenticated;

-- Older browser tabs and direct client writes must not review only part of a
-- submitted period or change its provenance. The authorized definer RPC above
-- reviews it as one transaction; trusted server roles retain maintenance access.
create function public.protect_whatsapp_vacation_review() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if current_user in ('authenticated','anon') and (old.source='whatsapp' or (tg_op='UPDATE' and new.source='whatsapp')) then
  raise exception using errcode='42501',message='Actualiza la pantalla y revisa el periodo completo desde Incidencias.';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger protect_whatsapp_vacation_review before update or delete on public.attendance_incidents for each row execute function public.protect_whatsapp_vacation_review();
revoke all on function public.protect_whatsapp_vacation_review() from public,anon,authenticated;
