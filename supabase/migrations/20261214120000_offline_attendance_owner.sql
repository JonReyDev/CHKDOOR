begin;

-- Keep offline captures attributable to the authenticated administrator who
-- recorded them. This also prevents a device-shared queue crossing accounts.
alter table public.clock_entries
  add column if not exists offline_recorded_by uuid references auth.users(id) on delete set null;

create or replace function public.validate_journey_insert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare target public.clock_entries; uid uuid := auth.uid();
begin
  perform pg_advisory_xact_lock(hashtextextended(new.employee_id::text,0));
  new.recorded_by := uid;
  new.created_at := now();
  if uid is not null and not public.is_org_admin(new.organization_id) then raise exception 'Solo administradores pueden capturar movimientos'; end if;
  if uid is not null and (new.source <> 'manual' or length(trim(coalesce(new.correction_note,''))) < 3) then raise exception 'Las capturas manuales necesitan un motivo de al menos 3 caracteres'; end if;
  if new.source = 'whatsapp' and new.provider_message_id is null then raise exception 'Falta identificador del mensaje de WhatsApp'; end if;
  if new.correction_action = 'void' and new.correction_of_entry_id is null then raise exception 'Indica el registro a anular'; end if;
  if new.correction_of_entry_id is not null then
    if uid is null or not public.is_org_admin(new.organization_id) then raise exception 'Corrección no autorizada'; end if;
    select * into target from public.clock_entries where id = new.correction_of_entry_id for update;
    if target.id is null or target.organization_id <> new.organization_id or target.employee_id <> new.employee_id or target.is_demo <> new.is_demo then raise exception 'Registro original no válido para esta empresa y empleado'; end if;
    if exists(select 1 from public.clock_entries where correction_of_entry_id=target.id) then raise exception 'El registro ya fue corregido; actualiza la vista'; end if;
  end if;
  if new.offline_client_id is not null then
    if uid is null or not public.is_org_admin(new.organization_id) then raise exception 'Solo un administrador autorizado puede sincronizar una captura sin conexión'; end if;
    new.offline_recorded_by := uid;
  end if;
  return new;
end $$;

revoke all on function public.validate_journey_insert() from public,anon,authenticated;
notify pgrst, 'reload schema';
commit;
