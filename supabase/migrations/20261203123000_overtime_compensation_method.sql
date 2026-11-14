begin;

alter table public.overtime_approvals
  add column if not exists compensation_method text not null default 'payment',
  add column if not exists compensatory_rest_date date;

alter table public.overtime_approvals
  drop constraint if exists overtime_approvals_compensation_method_check;
alter table public.overtime_approvals
  add constraint overtime_approvals_compensation_method_check
  check (
    (compensation_method = 'payment' and compensatory_rest_date is null)
    or (compensation_method = 'rest' and compensatory_rest_date is not null)
  );

drop function if exists public.review_overtime(uuid,date,text,numeric,text);
create function public.review_overtime(
  target_employee uuid,
  target_date date,
  answer text,
  hours numeric,
  expected_revision text,
  requested_compensation text default 'payment',
  rest_date date default null
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare org uuid;
begin
  select organization_id into org from public.employees where id=target_employee;
  if org is null or not public.is_org_admin(org) then raise exception 'Solo administradores pueden revisar horas extras'; end if;
  perform pg_advisory_xact_lock(hashtextextended(org::text,1));
  if public.journey_revision(org)<>expected_revision then raise exception 'Los datos cambiaron. Actualiza el reporte antes de revisar'; end if;
  if answer not in ('approved','rejected','pending') or hours is null or hours<=0 or hours>24 then raise exception 'Revisa la decisión y las horas'; end if;
  if requested_compensation not in ('payment','rest') then raise exception 'Elige pago o descanso compensatorio'; end if;
  if answer='approved' and requested_compensation='rest' and (rest_date is null or rest_date<=target_date) then
    raise exception 'El descanso compensatorio debe tener una fecha posterior a las horas extra';
  end if;
  if answer<>'approved' then requested_compensation:='payment'; rest_date:=null; end if;
  if answer='pending' then
    delete from public.overtime_approvals where organization_id=org and employee_id=target_employee and work_date=target_date;
  else
    insert into public.overtime_approvals(organization_id,employee_id,work_date,approved_hours,status,approved_by,approved_at,compensation_method,compensatory_rest_date)
      values(org,target_employee,target_date,hours,answer,auth.uid(),now(),requested_compensation,rest_date)
      on conflict(organization_id,employee_id,work_date) do update set approved_hours=excluded.approved_hours,status=excluded.status,approved_by=excluded.approved_by,approved_at=excluded.approved_at,compensation_method=excluded.compensation_method,compensatory_rest_date=excluded.compensatory_rest_date;
  end if;
end $$;
revoke all on function public.review_overtime(uuid,date,text,numeric,text,text,date) from public,anon;
grant execute on function public.review_overtime(uuid,date,text,numeric,text,text,date) to authenticated;

notify pgrst,'reload schema';
commit;
