begin;

alter table public.attendance_incidents
  add column if not exists work_center_assignment_reason text,
  add constraint attendance_incidents_work_center_assignment_reason_length
    check (
      work_center_assignment_reason is null
      or char_length(trim(work_center_assignment_reason)) between 5 and 500
    );

create function public.guard_incident_work_center_assignment() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if new.work_center_id is distinct from old.work_center_id then
    if new.work_center_id is null then
      raise exception 'No se puede quitar el centro de una incidencia ya asignada.'
        using errcode = '23514';
    end if;
    if auth.uid() is null or not public.is_org_admin(new.organization_id) then
      raise exception 'Solo un administrador puede asignar el centro histórico.'
        using errcode = '42501';
    end if;
    if char_length(trim(coalesce(new.work_center_assignment_reason, ''))) not between 5 and 500 then
      raise exception 'Indica un motivo de entre 5 y 500 caracteres.'
        using errcode = '23514';
    end if;
  elsif new.work_center_assignment_reason is distinct from old.work_center_assignment_reason then
    raise exception 'El motivo solo se puede modificar junto con el centro.'
      using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger guard_incident_work_center_assignment
  before update of work_center_id, work_center_assignment_reason
  on public.attendance_incidents
  for each row execute function public.guard_incident_work_center_assignment();

revoke all on function public.guard_incident_work_center_assignment() from public, anon, authenticated;

commit;
