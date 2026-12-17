begin;

-- Registro Electrónico de la Jornada Laboral (DOF 16/12/2026, nota 5807804),
-- Disposición Cuarta, fracción III: el registro debe identificar a la persona
-- trabajadora con nombre, CURP y puesto o categoría.
-- La columna nace nullable para no romper empleados existentes; la app la
-- exige en alta/edición y bloquea la exportación formal si falta o es inválida.
alter table public.employees
  add column if not exists curp text;

alter table public.employees
  drop constraint if exists employees_curp_format;
alter table public.employees
  add constraint employees_curp_format
  check (
    curp is null
    or curp ~ '^[A-ZÑ]{4}[0-9]{6}[HMX][A-Z]{2}[B-DF-HJ-NP-TV-ZÑ]{3}[A-Z0-9][0-9]$'
  );

-- Una CURP por empresa (la misma persona podría trabajar en dos empresas
-- clientes distintas, por eso la unicidad es por organización).
create unique index if not exists employees_org_curp_uidx
  on public.employees (organization_id, upper(trim(curp)))
  where curp is not null and trim(curp) <> '';

comment on column public.employees.curp is
  'CURP de la persona trabajadora (18 caracteres). Requerida por el Registro Electrónico de la Jornada Laboral; nullable solo para empleados previos a su captura.';

commit;
