-- Unused schedule configuration does not make an otherwise empty company historical.
create or replace function public.manage_organization(p_id uuid, p_action text, p_name text)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare company public.organizations; relation record; occupied boolean;
begin
  select * into company from public.organizations where id=p_id for update;
  if not found or auth.uid() is null or company.created_by <> auth.uid() then
    raise exception 'Solo el propietario puede administrar el archivo o eliminar esta empresa.';
  end if;
  if p_name is distinct from company.name then raise exception 'Escribe el nombre exacto de la empresa para confirmar.'; end if;
  if p_action='archive' then
    update public.organizations set archived_at=now(),updated_at=now() where id=p_id;
  elsif p_action='restore' then
    update public.organizations set archived_at=null,updated_at=now() where id=p_id;
  elsif p_action='delete' then
    -- Include all company-scoped tables, even those with cascading foreign keys.
    for relation in select c.table_name from information_schema.columns c
      join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name
      where c.table_schema='public' and c.column_name='organization_id' and t.table_type='BASE TABLE'
      and c.table_name not in ('organization_members','organization_registrations','work_schedules')
    loop
      execute format('select exists(select 1 from public.%I where organization_id=$1)',relation.table_name) into occupied using p_id;
      if occupied then raise exception 'Esta empresa tiene empleados o historial. Archívala para conservar sus datos.'; end if;
    end loop;
    delete from public.organizations where id=p_id;
  else raise exception 'Acción de empresa no válida.';
  end if;
end $$;

create or replace function public.audit_journey_change() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare oldj jsonb; newj jsonb; org uuid; who text;
begin
  if tg_op <> 'INSERT' then oldj := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then newj := to_jsonb(new); end if;
  org := case when tg_table_name='organizations' then (newj->>'id')::uuid else coalesce((newj->>'organization_id')::uuid,(oldj->>'organization_id')::uuid) end;
  -- A cascading company delete must not recreate audit/version rows for its schedules.
  -- Standalone schedule deletes still have a parent and retain the normal audit trail.
  if tg_op='DELETE' and tg_table_name='work_schedules'
     and not exists(select 1 from public.organizations where id=org) then return old; end if;
  select coalesce(raw_user_meta_data->>'full_name',email) into who from auth.users where id=auth.uid();
  if org is not null then insert into public.journey_audit(organization_id,entity,entity_id,operation,actor_id,actor_name,old_value,new_value)
    values(org,tg_table_name,coalesce(newj->>'id',oldj->>'id',newj->>'employee_id',oldj->>'employee_id'),tg_op,auth.uid(),who,oldj,newj); end if;
  if tg_table_name='work_schedules' then
    if tg_op='DELETE' then newj := oldj || jsonb_build_object('active',false,'effective_from',current_date); end if;
    insert into public.schedule_versions(organization_id,schedule_id,effective_from,snapshot) values(org,(newj->>'id')::uuid,(newj->>'effective_from')::date,newj);
  end if;
  return coalesce(new,old);
end $$;
