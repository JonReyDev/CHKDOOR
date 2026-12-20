begin;

-- Precio oficial nuevo, aprobado por Jony el 19 dic 2026:
-- $289 MXN al mes, IVA incluido, hasta 10 colaboradores;
-- cada colaborador adicional desde el 11 cuesta $29 MXN al mes
-- (11 colaboradores = $318). Competidores empiezan ~$300 mas IVA,
-- asi que $289 IVA incluido sigue leyendose mas barato.
-- pricing_monthly_amount solo se usa al reservar una contratacion
-- nueva (reserve_billing_checkout); las suscripciones y
-- autorizaciones historicas conservan su monthly_amount guardado
-- (p. ej. $249) y no se tocan ni se reescriben.
create or replace function public.pricing_monthly_amount(employee_count integer)
returns numeric language sql immutable strict set search_path=pg_catalog,public as $$
  select 289::numeric + greatest(employee_count - 10, 0) * 29::numeric
$$;
revoke all on function public.pricing_monthly_amount(integer) from public,anon,authenticated;
grant execute on function public.pricing_monthly_amount(integer) to authenticated,service_role;

commit;
