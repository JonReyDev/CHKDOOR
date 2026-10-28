begin;
create extension if not exists pgcrypto with schema extensions;
alter table public.clock_entries add column if not exists is_demo boolean not null default false;
alter table public.clock_entries add column if not exists recorded_by uuid references auth.users(id);
alter table public.clock_entries add column if not exists provider_message_id text;
alter table public.clock_entries add column if not exists break_paid boolean not null default true;
alter table public.clock_entries add column if not exists correction_action text not null default 'replace' check (correction_action in ('replace','void'));
update public.clock_entries set is_demo = true where raw_message like '[SIMULACIÓN]%';
alter table public.clock_entries drop constraint if exists clock_entries_type_check;
alter table public.clock_entries add constraint clock_entries_type_check check (type in ('in','out','break_start','break_end'));
create unique index if not exists clock_entries_provider_message_uidx on public.clock_entries(provider_message_id) where provider_message_id is not null;
create unique index if not exists clock_entries_one_successor on public.clock_entries(correction_of_entry_id) where correction_of_entry_id is not null;
alter table public.work_schedules add column if not exists lunch_paid boolean not null default true;
alter table public.work_schedules add column if not exists effective_from date not null default current_date;
-- Initial versions are a baseline, not a reconstruction of changes that predate this migration.
update public.work_schedules s set effective_from = (s.created_at at time zone o.time_zone)::date from public.organizations o where s.organization_id = o.id;

create table public.journey_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity text not null, entity_id text not null, operation text not null,
  actor_id uuid references auth.users(id), actor_name text, occurred_at timestamptz not null default now(),
  old_value jsonb, new_value jsonb
);
create table public.schedule_versions (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  schedule_id uuid not null, effective_from date not null,
  captured_at timestamptz not null default now(), snapshot jsonb not null
);
insert into public.schedule_versions(organization_id,schedule_id,effective_from,snapshot)
select organization_id,id,effective_from,to_jsonb(s) from public.work_schedules s;
create table public.employee_schedule_assignments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  employee_id uuid not null, schedule_name text not null, starts_on date not null, ends_on date,
  check (ends_on is null or ends_on >= starts_on),
  foreign key(employee_id,organization_id) references public.employees(id,organization_id)
);
create table public.worker_accounts (
  employee_id uuid primary key references public.employees(id) on delete restrict,
  organization_id uuid not null references public.organizations(id),
  user_id uuid not null references auth.users(id) on delete restrict,
  linked_by uuid not null references auth.users(id), linked_at timestamptz not null default now(),
  foreign key(employee_id,organization_id) references public.employees(id,organization_id)
);
create table public.journey_reviews (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  employee_id uuid not null, work_date date not null, worker_user_id uuid not null references auth.users(id),
  decision text not null check(decision in ('accepted','disputed')), note text not null default '',
  fingerprint text not null, snapshot jsonb not null, created_at timestamptz not null default now(),
  foreign key(employee_id,organization_id) references public.employees(id,organization_id),
  unique(employee_id,work_date,fingerprint)
);

create function public.prevent_journey_mutation() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin raise exception 'El historial es inmutable. Registra una corrección nueva con autor y motivo.'; end $$;
create trigger immutable_clock_entries before update or delete on public.clock_entries for each row execute function public.prevent_journey_mutation();
create trigger immutable_journey_audit before update or delete on public.journey_audit for each row execute function public.prevent_journey_mutation();
create trigger immutable_schedule_versions before update or delete on public.schedule_versions for each row execute function public.prevent_journey_mutation();
create trigger immutable_journey_reviews before update or delete on public.journey_reviews for each row execute function public.prevent_journey_mutation();

create function public.validate_journey_insert() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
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
  return new;
end $$;
create trigger validate_journey_insert before insert on public.clock_entries for each row execute function public.validate_journey_insert();

create view public.effective_clock_entries with (security_invoker = true) as
select e.* from public.clock_entries e where e.correction_action <> 'void'
and not exists(select 1 from public.clock_entries c where c.correction_of_entry_id=e.id);
grant select on public.effective_clock_entries to authenticated, service_role;

create function public.audit_journey_change() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare oldj jsonb; newj jsonb; org uuid; who text;
begin
  if tg_op <> 'INSERT' then oldj := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then newj := to_jsonb(new); end if;
  org := case when tg_table_name='organizations' then (newj->>'id')::uuid else coalesce((newj->>'organization_id')::uuid,(oldj->>'organization_id')::uuid) end;
  select coalesce(raw_user_meta_data->>'full_name',email) into who from auth.users where id=auth.uid();
  if org is not null then insert into public.journey_audit(organization_id,entity,entity_id,operation,actor_id,actor_name,old_value,new_value)
    values(org,tg_table_name,coalesce(newj->>'id',oldj->>'id',newj->>'employee_id',oldj->>'employee_id'),tg_op,auth.uid(),who,oldj,newj); end if;
  if tg_table_name='work_schedules' then
    if tg_op='DELETE' then newj := oldj || jsonb_build_object('active',false,'effective_from',current_date); end if;
    insert into public.schedule_versions(organization_id,schedule_id,effective_from,snapshot) values(org,(newj->>'id')::uuid,(newj->>'effective_from')::date,newj);
  end if;
  return coalesce(new,old);
end $$;
create trigger audit_clock_entries after insert on public.clock_entries for each row execute function public.audit_journey_change();
create trigger audit_work_schedules after insert or update or delete on public.work_schedules for each row execute function public.audit_journey_change();
create trigger audit_employee_assignments after insert or update or delete on public.employee_schedule_assignments for each row execute function public.audit_journey_change();
create trigger audit_overtime_reviews after insert or update or delete on public.overtime_approvals for each row execute function public.audit_journey_change();
create trigger audit_incident_reviews after insert or update or delete on public.attendance_incidents for each row execute function public.audit_journey_change();
create trigger audit_worker_accounts after insert or update or delete on public.worker_accounts for each row execute function public.audit_journey_change();
create trigger audit_worker_reviews after insert on public.journey_reviews for each row execute function public.audit_journey_change();
create trigger audit_employee_changes after insert or update or delete on public.employees for each row execute function public.audit_journey_change();
create trigger audit_organization_changes after update on public.organizations for each row execute function public.audit_journey_change();

create function public.check_assignment_dates() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.employee_id::text,0));
  if not exists(select 1 from public.work_schedules where organization_id=new.organization_id and name=new.schedule_name and active) then raise exception 'El turno no existe'; end if;
  if exists(select 1 from public.employee_schedule_assignments where employee_id=new.employee_id and id<>new.id and daterange(starts_on,ends_on,'[]') && daterange(new.starts_on,new.ends_on,'[]')) then raise exception 'Ya hay un turno asignado en ese periodo'; end if;
  return new;
end $$;
create trigger check_assignment_dates before insert or update on public.employee_schedule_assignments for each row execute function public.check_assignment_dates();

alter table public.journey_audit enable row level security;
alter table public.schedule_versions enable row level security;
alter table public.employee_schedule_assignments enable row level security;
alter table public.worker_accounts enable row level security;
alter table public.journey_reviews enable row level security;
create policy audit_read on public.journey_audit for select to authenticated using(public.is_org_admin(organization_id));
create policy schedule_versions_read on public.schedule_versions for select to authenticated using(public.is_org_member(organization_id));
create policy assignments_read on public.employee_schedule_assignments for select to authenticated using(public.is_org_member(organization_id));
create policy assignments_write on public.employee_schedule_assignments for all to authenticated using(public.is_org_admin(organization_id)) with check(public.is_org_admin(organization_id));
create policy worker_accounts_read on public.worker_accounts for select to authenticated using(user_id=auth.uid() or public.is_org_admin(organization_id));
create policy journey_reviews_read on public.journey_reviews for select to authenticated using(worker_user_id=auth.uid() or public.is_org_admin(organization_id));
grant select on public.journey_audit, public.schedule_versions, public.worker_accounts, public.journey_reviews to authenticated;
grant select,insert,update,delete on public.employee_schedule_assignments to authenticated;
revoke all on public.journey_audit,public.schedule_versions,public.worker_accounts,public.journey_reviews from anon;

create function public.link_worker_account(target_employee uuid, account_email text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare emp public.employees; account_id uuid;
begin
  select * into emp from public.employees where id=target_employee;
  if emp.id is null or not public.is_org_admin(emp.organization_id) then raise exception 'Acceso no autorizado'; end if;
  select id into account_id from auth.users where lower(email)=lower(trim(account_email)) and email_confirmed_at is not null;
  if account_id is null then raise exception 'El trabajador debe crear y confirmar primero su cuenta de correo'; end if;
  insert into public.worker_accounts(employee_id,organization_id,user_id,linked_by) values(emp.id,emp.organization_id,account_id,auth.uid())
    on conflict(employee_id) do update set user_id=excluded.user_id,linked_by=excluded.linked_by,linked_at=now();
end $$;
create function public.my_worker_profiles() returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
select coalesce(jsonb_agg(jsonb_build_object('employee_id',e.id,'name',e.name,'organization_id',o.id,'company',o.name,'time_zone',o.time_zone)), '[]'::jsonb)
from public.worker_accounts w join public.employees e on e.id=w.employee_id join public.organizations o on o.id=w.organization_id
where w.user_id=auth.uid(); $$;

create function public.journey_bundle(target_employee uuid, target_date date) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare emp public.employees; zone text; payload jsonb; start_day date; end_day date;
begin
  select * into emp from public.employees where id=target_employee;
  if emp.id is null or not (public.is_org_admin(emp.organization_id) or exists(select 1 from public.worker_accounts where employee_id=emp.id and user_id=auth.uid())) then raise exception 'Acceso no autorizado'; end if;
  select time_zone into zone from public.organizations where id=emp.organization_id;
  start_day := date_trunc('week',target_date::timestamp)::date - 1;
  end_day := target_date + 2;
  payload := jsonb_build_object('employee_id',emp.id,'date',target_date,'time_zone',zone,'rules_version','mx-2026-v1',
    'entries',coalesce((select jsonb_agg(to_jsonb(e) order by timestamp,id) from public.effective_clock_entries e where e.employee_id=emp.id and not e.is_demo and e.timestamp >= (start_day::timestamp at time zone zone) and e.timestamp < (end_day::timestamp at time zone zone)),'[]'::jsonb),
    'schedules',coalesce((select jsonb_agg(snapshot || jsonb_build_object('effective_from',effective_from,'captured_at',captured_at) order by id) from public.schedule_versions where organization_id=emp.organization_id and effective_from<=target_date),'[]'::jsonb),
    'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by starts_on,id) from public.employee_schedule_assignments a where employee_id=emp.id),'[]'::jsonb));
  return jsonb_build_object('payload',payload,'fingerprint',encode(extensions.digest(payload::text,'sha256'),'hex'),
    'reviews',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from public.journey_reviews r where employee_id=emp.id and work_date=target_date),'[]'::jsonb));
end $$;
create function public.review_my_journey(target_employee uuid,target_date date,expected_fingerprint text,answer text,reason text default '') returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare bundle jsonb; org uuid; p jsonb; current_day date; opened_day date; opened_at timestamptz; paused boolean := false; invalid boolean := false; completed integer := 0;
begin
  select organization_id into org from public.worker_accounts where employee_id=target_employee and user_id=auth.uid();
  if org is null then raise exception 'Solo el trabajador vinculado puede aceptar o disputar su jornada'; end if;
  perform pg_advisory_xact_lock(hashtextextended(org::text,1));
  perform pg_advisory_xact_lock(hashtextextended(target_employee::text,0));
  if answer not in ('accepted','disputed') or (answer='disputed' and length(trim(reason))<3) then raise exception 'Indica la decisión y el motivo de inconformidad'; end if;
  bundle := public.journey_bundle(target_employee,target_date);
  if bundle->>'fingerprint' <> expected_fingerprint then raise exception 'La jornada cambió. Actualiza y revisa de nuevo'; end if;
  if target_date > (now() at time zone (bundle->'payload'->>'time_zone'))::date then raise exception 'No se revisan jornadas futuras'; end if;
  if not exists(select 1 from jsonb_array_elements(bundle->'payload'->'entries') e where (e->>'timestamp')::timestamptz at time zone (bundle->'payload'->>'time_zone') >= target_date::timestamp and (e->>'timestamp')::timestamptz at time zone (bundle->'payload'->>'time_zone') < (target_date+1)::timestamp) then raise exception 'No hay registros para revisar'; end if;
  if answer='accepted' then
    for p in select e from jsonb_array_elements(bundle->'payload'->'entries') e order by (e->>'timestamp')::timestamptz,e->>'id' loop
      current_day := ((p->>'timestamp')::timestamptz at time zone (bundle->'payload'->>'time_zone'))::date;
      if p->>'type'='in' then
        if opened_day=target_date then invalid := true; end if;
        opened_day := current_day; opened_at := (p->>'timestamp')::timestamptz; paused := false;
      elsif p->>'type'='break_start' then
        if (opened_day=target_date and paused) or (opened_day is null and current_day=target_date) then invalid := true; end if;
        paused := true;
      elsif p->>'type'='break_end' then
        if (opened_day=target_date and not paused) or (opened_day is null and current_day=target_date) then invalid := true; end if;
        paused := false;
      elsif p->>'type'='out' then
        if opened_day=target_date then
          if paused or (p->>'timestamp')::timestamptz<=opened_at or (p->>'timestamp')::timestamptz-opened_at>interval '24 hours' then invalid := true; end if;
          completed := completed+1;
        elsif opened_day is null and current_day=target_date then invalid := true;
        end if;
        opened_day := null; paused := false;
      end if;
    end loop;
    if invalid or opened_day=target_date or completed=0 then raise exception 'Corrige las entradas, salidas y pausas incompletas antes de aceptar'; end if;
  end if;
  insert into public.journey_reviews(organization_id,employee_id,work_date,worker_user_id,decision,note,fingerprint,snapshot)
    values(org,target_employee,target_date,auth.uid(),answer,left(trim(reason),1000),expected_fingerprint,bundle->'payload');
end $$;
-- Every configuration change shares the organization lock with worker reviews.
create function public.lock_journey_scope() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare j jsonb; org uuid;
begin
  j := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  org := case when tg_table_name='organizations' then (j->>'id')::uuid else (j->>'organization_id')::uuid end;
  perform pg_advisory_xact_lock(hashtextextended(org::text,1));
  return coalesce(new,old);
end $$;
create trigger a_lock_scope before insert on public.clock_entries for each row execute function public.lock_journey_scope();
create trigger a_lock_scope before insert or update or delete on public.work_schedules for each row execute function public.lock_journey_scope();
create trigger a_lock_scope before insert or update or delete on public.employee_schedule_assignments for each row execute function public.lock_journey_scope();
create trigger a_lock_scope before update on public.organizations for each row execute function public.lock_journey_scope();
create trigger a_lock_scope before insert or update or delete on public.worker_accounts for each row execute function public.lock_journey_scope();
create function public.invalidate_overtime_review() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare j jsonb; org uuid; zone text; day date; emp uuid;
begin
  j := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  org := (j->>'organization_id')::uuid;
  select time_zone into zone from public.organizations where id=org;
  if tg_table_name='clock_entries' then
    if new.is_demo then return new; end if;
    emp := new.employee_id;
    day := (new.timestamp at time zone zone)::date - 1;
    if new.correction_of_entry_id is not null then select least(day,(timestamp at time zone zone)::date-1) into day from public.clock_entries where id=new.correction_of_entry_id; end if;
  elsif tg_table_name='employee_schedule_assignments' then emp := (j->>'employee_id')::uuid; day := (j->>'starts_on')::date;
  else day := (j->>'effective_from')::date;
  end if;
  delete from public.overtime_approvals where organization_id=org and (emp is null or employee_id=emp) and work_date>=date_trunc('week',day::timestamp)::date;
  return coalesce(new,old);
end $$;
create trigger invalidate_overtime after insert on public.clock_entries for each row execute function public.invalidate_overtime_review();
create trigger invalidate_overtime after insert or update or delete on public.work_schedules for each row execute function public.invalidate_overtime_review();
create trigger invalidate_overtime after insert or update or delete on public.employee_schedule_assignments for each row execute function public.invalidate_overtime_review();
revoke all on function public.lock_journey_scope(),public.invalidate_overtime_review() from public,anon,authenticated;
create function public.journey_revision(target_org uuid) returns text language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not public.is_org_member(target_org) then raise exception 'Acceso no autorizado'; end if;
  return coalesce((select max(id)::text from public.journey_audit where organization_id=target_org),'0');
end $$;
create function public.review_overtime(target_employee uuid,target_date date,answer text,hours numeric,expected_revision text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare org uuid;
begin
  select organization_id into org from public.employees where id=target_employee;
  if org is null or not public.is_org_admin(org) then raise exception 'Solo administradores pueden revisar horas extras'; end if;
  perform pg_advisory_xact_lock(hashtextextended(org::text,1));
  if public.journey_revision(org)<>expected_revision then raise exception 'Los datos cambiaron. Actualiza el reporte antes de revisar'; end if;
  if answer not in ('approved','rejected','pending') or hours is null or hours<=0 or hours>24 then raise exception 'Revisa la decisión y las horas'; end if;
  if answer='pending' then
    delete from public.overtime_approvals where organization_id=org and employee_id=target_employee and work_date=target_date;
  else
    insert into public.overtime_approvals(organization_id,employee_id,work_date,approved_hours,status,approved_by,approved_at)
      values(org,target_employee,target_date,hours,answer,auth.uid(),now())
      on conflict(organization_id,employee_id,work_date) do update set approved_hours=excluded.approved_hours,status=excluded.status,approved_by=excluded.approved_by,approved_at=excluded.approved_at;
  end if;
end $$;
revoke all on function public.journey_revision(uuid),public.review_overtime(uuid,date,text,numeric,text) from public,anon;
grant execute on function public.journey_revision(uuid),public.review_overtime(uuid,date,text,numeric,text) to authenticated;
revoke insert,update,delete on public.overtime_approvals from authenticated;
revoke all on function public.link_worker_account(uuid,text),public.my_worker_profiles(),public.journey_bundle(uuid,date),public.review_my_journey(uuid,date,text,text,text) from public,anon;
grant execute on function public.link_worker_account(uuid,text),public.my_worker_profiles(),public.journey_bundle(uuid,date),public.review_my_journey(uuid,date,text,text,text) to authenticated;
-- Trigger functions must not be callable as public RPC endpoints.
revoke all on function public.prevent_journey_mutation(),public.validate_journey_insert(),public.audit_journey_change(),public.check_assignment_dates() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
