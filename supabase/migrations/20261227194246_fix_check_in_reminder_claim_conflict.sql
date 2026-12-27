begin;

create or replace function public.claim_check_in_reminders(batch_size integer default 50)
returns table (id bigint, organization_id uuid, employee_id uuid, scheduled_at timestamptz)
language plpgsql volatile security definer set search_path = pg_catalog, public as $$
begin
  insert into public.check_in_reminder_jobs (organization_id, employee_id, work_date, scheduled_at)
  select distinct on (e.id, local_day.work_date)
    e.organization_id,
    e.id,
    local_day.work_date,
    (local_day.work_date + (schedule.snapshot ->> 'starts_at')::time) at time zone org.time_zone
  from public.employees e
  join public.organizations org on org.id = e.organization_id
  cross join lateral (
    select (now() at time zone org.time_zone)::date as work_date
  ) local_day
  join public.employee_schedule_assignments assignment
    on assignment.employee_id = e.id
    and assignment.organization_id = e.organization_id
    and assignment.starts_on <= local_day.work_date
    and (assignment.ends_on is null or assignment.ends_on >= local_day.work_date)
  join lateral (
    select version.snapshot
    from public.schedule_versions version
    where version.organization_id = e.organization_id
      and version.snapshot ->> 'name' = assignment.schedule_name
      and (version.snapshot ->> 'weekday')::smallint = extract(dow from local_day.work_date)::smallint
      and version.effective_from <= local_day.work_date
    order by version.effective_from desc, version.captured_at desc, version.id desc
    limit 1
  ) schedule on (schedule.snapshot ->> 'active')::boolean
  where e.active
    and e.whatsapp_opt_in_at is not null
    and coalesce(e.phone, '') <> ''
    and not exists (
      select 1
      from public.whatsapp_phone_opt_outs opt_out
      where opt_out.phone_key = e.phone_key
    )
    and now() >= ((local_day.work_date + (schedule.snapshot ->> 'starts_at')::time) at time zone org.time_zone) + interval '15 minutes'
    and not exists (
      select 1
      from public.effective_clock_entries entry
      where entry.employee_id = e.id
        and entry.organization_id = e.organization_id
        and entry.type = 'in'
        and (entry.timestamp at time zone org.time_zone)::date = local_day.work_date
    )
  order by e.id, local_day.work_date, schedule.snapshot ->> 'starts_at'
  on conflict on constraint check_in_reminder_jobs_employee_id_work_date_key do nothing;

  update public.check_in_reminder_jobs job
  set state = 'cancelled'
  where job.state = 'pending'
    and exists (
      select 1
      from public.effective_clock_entries entry
      join public.organizations org on org.id = job.organization_id
      where entry.employee_id = job.employee_id
        and entry.organization_id = job.organization_id
        and entry.type = 'in'
        and (entry.timestamp at time zone org.time_zone)::date = job.work_date
    );

  return query
  with claimed as (
    select job.id
    from public.check_in_reminder_jobs job
    join public.organizations org on org.id = job.organization_id
    where job.state = 'pending'
      and job.work_date = (now() at time zone org.time_zone)::date
      and job.scheduled_at + interval '15 minutes' <= now()
      and not exists (
        select 1
        from public.effective_clock_entries entry
        where entry.employee_id = job.employee_id
          and entry.organization_id = job.organization_id
          and entry.type = 'in'
          and (entry.timestamp at time zone org.time_zone)::date = job.work_date
      )
    order by job.scheduled_at, job.id
    for update of job skip locked
    limit least(greatest(batch_size, 1), 200)
  )
  update public.check_in_reminder_jobs job
  set state = 'sending', attempted_at = now()
  from claimed
  where job.id = claimed.id
  returning job.id, job.organization_id, job.employee_id, job.scheduled_at;
end;
$$;


revoke all on function public.claim_check_in_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_check_in_reminders(integer) to service_role;
notify pgrst, 'reload schema';
commit;
