alter table public.organizations add column archived_at timestamptz;

-- Only the owner can archive, restore or delete a company.
create function public.manage_organization(p_id uuid, p_action text, p_name text)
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
      and c.table_name not in ('organization_members','organization_registrations')
    loop
      execute format('select exists(select 1 from public.%I where organization_id=$1)',relation.table_name) into occupied using p_id;
      if occupied then raise exception 'Esta empresa tiene empleados, configuración o historial. Archívala para conservar sus datos.'; end if;
    end loop;
    delete from public.organizations where id=p_id;
  else raise exception 'Acción de empresa no válida.';
  end if;
end $$;
revoke all on function public.manage_organization(uuid,text,text) from public,anon;
grant execute on function public.manage_organization(uuid,text,text) to authenticated;
-- Prevent direct deletion from bypassing the empty-company check.
drop policy if exists organizations_delete_owner on public.organizations;

create function public.guard_company_archive() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if new.archived_at is distinct from old.archived_at and
    (auth.uid() is null or old.created_by <> auth.uid()) then
    raise exception 'Solo el propietario puede archivar o restaurar esta empresa.';
  end if;
  return new;
end $$;
create trigger guard_company_archive before update on public.organizations
for each row execute function public.guard_company_archive();
revoke all on function public.guard_company_archive() from public,anon,authenticated;
