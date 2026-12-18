begin;

-- Asignación histórica de centro a movimientos que quedaron sin centro
-- (anteriores a la captura automática de 20261201233000 o de empleados que
-- aún no tenían centro asignado). El movimiento original es inmutable: la
-- asignación se hace anexando una corrección idéntica en tipo y hora, ya con
-- centro, autor (recorded_by) y motivo (correction_note). Antes, el trigger
-- de captura sobrescribía siempre el centro de la corrección con el del
-- original, así que ni corrigiendo se podía asignar el centro.
-- Solo se permite completar el centro cuando el original no tiene ninguno;
-- si ya tiene centro, la corrección lo hereda como hasta ahora.

create or replace function public.capture_attendance_work_center() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare local_day date; zone text; original_center uuid;
begin
  if tg_table_name = 'clock_entries' then
    if new.correction_of_entry_id is not null then
      select work_center_id into original_center
      from public.clock_entries
      where id = new.correction_of_entry_id
        and organization_id = new.organization_id
        and employee_id = new.employee_id;
      if original_center is not null then
        new.work_center_id := original_center;
        return new;
      end if;
      if new.work_center_id is not null then
        if auth.uid() is null or not public.is_org_admin(new.organization_id) then
          raise exception 'Solo un administrador puede asignar el centro histórico.'
            using errcode = '42501';
        end if;
        if char_length(trim(coalesce(new.correction_note, ''))) < 5 then
          raise exception 'Indica un motivo de al menos 5 caracteres para asignar el centro.'
            using errcode = '23514';
        end if;
        if not exists (
          select 1 from public.work_centers
          where id = new.work_center_id
            and organization_id = new.organization_id
            and active
        ) then
          raise exception 'El centro de trabajo no existe o no está activo en esta empresa.'
            using errcode = '23514';
        end if;
        return new;
      end if;
      return new;
    end if;
    select time_zone into zone from public.organizations where id = new.organization_id;
    local_day := (new.timestamp at time zone zone)::date;
  else
    local_day := new.incident_date;
  end if;

  select work_center_id into new.work_center_id
  from public.employee_work_center_assignments
  where employee_id = new.employee_id
    and organization_id = new.organization_id
    and starts_on <= local_day
    and (ends_on is null or ends_on >= local_day)
  order by starts_on desc
  limit 1;
  return new;
end
$$;

revoke all on function public.capture_attendance_work_center() from public, anon, authenticated;

commit;
