begin;

-- All paths, including direct employee updates, share the clock-entry locks.
create function public.guard_employee_deactivation() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare last_type text;
begin
  perform pg_advisory_xact_lock(hashtextextended(old.organization_id::text,1));
  perform pg_advisory_xact_lock(hashtextextended(old.id::text,0));
  if old.active and not new.active then
    select type into last_type from public.effective_clock_entries
      where employee_id=old.id and not is_demo
        and coalesce(raw_message,'') not like '[SIMULACIÓN]%'
        and type in ('in','out') order by timestamp desc,id desc limit 1;
    if last_type='in' then raise exception 'No se puede dar de baja: el empleado tiene una jornada abierta. Registra su salida primero.'; end if;
  end if;
  return new;
end $$;
create trigger a_guard_employee_deactivation before update on public.employees
for each row execute function public.guard_employee_deactivation();

create function public.guard_inactive_whatsapp_entry() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  -- a_lock_scope already owns the organization lock before this trigger.
  perform pg_advisory_xact_lock(hashtextextended(new.employee_id::text,0));
  if new.source='whatsapp' and not exists(select 1 from public.employees where id=new.employee_id and active) then
    raise exception 'El empleado está inactivo';
  end if;
  return new;
end $$;
create trigger b_guard_inactive_whatsapp_entry before insert on public.clock_entries
for each row execute function public.guard_inactive_whatsapp_entry();
revoke all on function public.guard_employee_deactivation(),public.guard_inactive_whatsapp_entry() from public,anon,authenticated;

-- Serialize manual leaves and employee changes with detection snapshots.
create trigger a_lock_scope before insert or delete on public.employees
for each row execute function public.lock_journey_scope();
create trigger a_lock_scope before insert or update or delete on public.attendance_incidents
for each row execute function public.lock_journey_scope();

create trigger a_lock_scope before insert or update or delete on public.employee_profiles
for each row execute function public.lock_journey_scope();
create trigger audit_employee_profiles after insert or update or delete on public.employee_profiles
for each row execute function public.audit_journey_change();

-- Defensive cleanup for installations that previously applied duplicate schema files.
do $$
declare t text; op text;
begin
  foreach t in array array['employees','clock_entries','payrolls','payroll_items'] loop
    foreach op in array array['select','insert','update','delete'] loop
      execute format('drop policy if exists %I on public.%I','anon_'||op||'_'||t,t);
    end loop;
  end loop;
end $$;

create table public.incident_notification_jobs (
  incident_id uuid primary key references public.attendance_incidents(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  state text not null default 'pending' check(state in ('pending','sending','sent','failed','cancelled')),
  created_at timestamptz not null default now(), attempted_at timestamptz, message_id text,
  error text
);
alter table public.incident_notification_jobs enable row level security;
revoke all on public.incident_notification_jobs from anon,authenticated;
grant select,insert,update,delete on public.incident_notification_jobs to service_role;

-- A single JSON result avoids PostgREST's row limit and gives a consistent snapshot.
create function public.attendance_snapshot(target_org uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
  select jsonb_build_object(
    'revision',coalesce((select max(id)::text from public.journey_audit where organization_id=o.id),'0'),
    'now',now(),'time_zone',o.time_zone,
    'employees',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'active',e.active,'hired_on',coalesce(p.hire_date,(e.created_at at time zone o.time_zone)::date))) from public.employees e left join public.employee_profiles p on p.employee_id=e.id where e.organization_id=o.id),'[]'::jsonb),
    'entries',coalesce((select jsonb_agg(to_jsonb(e) order by timestamp,id) from public.effective_clock_entries e where e.organization_id=o.id and not e.is_demo and timestamp >= (((now() at time zone o.time_zone)::date-14)::timestamp at time zone o.time_zone) and timestamp<=now()),'[]'::jsonb),
    'schedules',coalesce((select jsonb_agg(snapshot || jsonb_build_object('effective_from',effective_from,'captured_at',captured_at) order by id) from public.schedule_versions where organization_id=o.id),'[]'::jsonb),
    'assignments',coalesce((select jsonb_agg(to_jsonb(a)) from public.employee_schedule_assignments a where organization_id=o.id),'[]'::jsonb),
    'incidents',coalesce((select jsonb_agg(to_jsonb(i)) from public.attendance_incidents i where organization_id=o.id and incident_date >= (now() at time zone o.time_zone)::date-13),'[]'::jsonb)
  ) from public.organizations o where o.id=target_org;
$$;

create function public.sync_attendance_incidents(target_org uuid, expected_revision text, desired jsonb, covered jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare current_revision text; item record; incident uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(target_org::text,1));
  select coalesce(max(id)::text,'0') into current_revision from public.journey_audit where organization_id=target_org;
  if current_revision is distinct from expected_revision then raise exception 'Los datos cambiaron durante la detección; reintenta.'; end if;
  update public.attendance_incidents i set status='resolved',resolved_at=now(),resolved_by=null,resolution_note='[Automático] Los registros o la programación ya no generan esta incidencia.'
    where i.organization_id=target_org and i.source='automatic' and i.status='open'
    and exists(select 1 from jsonb_to_recordset(covered) as c(employee_id uuid,incident_date date) where c.employee_id=i.employee_id and c.incident_date=i.incident_date)
    and not exists(select 1 from jsonb_to_recordset(desired) as d(employee_id uuid,incident_date date,incident_type text) where d.employee_id=i.employee_id and d.incident_date=i.incident_date and d.incident_type=i.incident_type);
  for item in select * from jsonb_to_recordset(desired) as d(employee_id uuid,incident_date date,incident_type text,scheduled_at timestamptz,related_entry_id uuid) loop
    if not exists(select 1 from public.employees where id=item.employee_id and organization_id=target_org) then raise exception 'Empleado ajeno a la empresa'; end if;
    incident:=null;
    insert into public.attendance_incidents(organization_id,employee_id,incident_date,incident_type,scheduled_at,related_entry_id,source)
      values(target_org,item.employee_id,item.incident_date,item.incident_type,item.scheduled_at,item.related_entry_id,'automatic')
      on conflict(organization_id,employee_id,incident_date,incident_type) do update
      set status='open',resolved_at=null,resolved_by=null,resolution_note=null,related_entry_id=excluded.related_entry_id,scheduled_at=excluded.scheduled_at
      where attendance_incidents.source='automatic' and attendance_incidents.status='resolved'
        and attendance_incidents.resolution_note like '[Automático]%'
      returning id into incident;
    -- Backfills repair history without sending weeks of old notifications.
    if incident is not null and item.scheduled_at>=now()-interval '24 hours' then
      insert into public.incident_notification_jobs(incident_id,organization_id) values(incident,target_org) on conflict do nothing;
    end if;
  end loop;
  update public.incident_notification_jobs j set state='cancelled' where j.organization_id=target_org and state='pending'
    and (j.created_at < now()-interval '24 hours' or exists(select 1 from public.attendance_incidents i where i.id=j.incident_id and i.status<>'open'));
end $$;

create function public.claim_incident_notifications(batch_size integer default 20) returns setof public.incident_notification_jobs
language sql volatile security definer set search_path=pg_catalog,public as $$
  update public.incident_notification_jobs set state='sending',attempted_at=now()
    where incident_id in (select incident_id from public.incident_notification_jobs where state='pending' and created_at>=now()-interval '24 hours' order by created_at,incident_id for update skip locked limit least(greatest(batch_size,1),50))
    returning *;
$$;
revoke all on function public.attendance_snapshot(uuid),public.sync_attendance_incidents(uuid,text,jsonb,jsonb),public.claim_incident_notifications(integer) from public,anon,authenticated;
grant execute on function public.attendance_snapshot(uuid),public.sync_attendance_incidents(uuid,text,jsonb,jsonb),public.claim_incident_notifications(integer) to service_role;
notify pgrst,'reload schema';
commit;
