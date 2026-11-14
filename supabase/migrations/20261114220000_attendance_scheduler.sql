begin;
-- Plain PostgreSQL test clusters do not ship these optional Supabase extensions.
do $$ begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') then execute 'create extension if not exists pg_cron'; end if;
 if exists(select 1 from pg_available_extensions where name='pg_net') then execute 'create extension if not exists pg_net with schema extensions'; end if;
 if exists(select 1 from pg_available_extensions where name='supabase_vault') then execute 'create extension if not exists supabase_vault'; end if;
end $$;
create table public.attendance_schedule_dispatches (
 slot timestamptz primary key,
 request_id bigint unique,
 created_at timestamptz not null default now(),
 completed_at timestamptz,
 http_status integer,
 failed boolean
);
alter table public.attendance_schedule_dispatches enable row level security;
revoke all on public.attendance_schedule_dispatches from public,anon,authenticated;

create function public.dispatch_attendance_maintenance() returns bigint language plpgsql security definer set search_path=pg_catalog,public as $$
declare endpoint text; credential text; current_slot timestamptz:=date_bin(interval '5 minutes',now(),'2026-01-01'::timestamptz); request bigint;
begin
 if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then raise exception 'Scheduler extensions unavailable'; end if;
 -- Persist response results before pg_net expires its short-lived response log.
 execute 'update public.attendance_schedule_dispatches d set completed_at=r.created,http_status=r.status_code,failed=coalesce(r.timed_out,false) or r.error_msg is not null or r.status_code is null or r.status_code not between 200 and 299 from net._http_response r where d.request_id=r.id and d.completed_at is null';
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into endpoint using 'attendance_maintenance_url';
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into credential using 'attendance_maintenance_secret_key';
 if endpoint is null or credential is null then raise exception 'Scheduler not configured'; end if;
 insert into public.attendance_schedule_dispatches(slot) values(current_slot) on conflict do nothing;
 if not found then return null; end if;
 execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 240000)' into request using endpoint,jsonb_build_object('apikey',credential,'Content-Type','application/json'),'{}'::jsonb;
 update public.attendance_schedule_dispatches set request_id=request where slot=current_slot;
 delete from public.attendance_schedule_dispatches where slot<now()-interval '30 days';
 return request;
end $$;

create function public.configure_attendance_scheduler(project_url text, server_key text) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare existing uuid; job bigint; target text:=rtrim(project_url,'/');
begin
 if target is null or target !~ '^https://[a-z]{20}\.supabase\.co$' or server_key is null or server_key not like 'sb_secret_%' then raise exception 'Invalid scheduler configuration'; end if;
 if to_regclass('vault.decrypted_secrets') is null or to_regclass('cron.job') is null or to_regnamespace('net') is null then raise exception 'Enable Supabase Cron, pg_net and Vault first'; end if;
 execute 'select id from vault.decrypted_secrets where name=$1' into existing using 'attendance_maintenance_url';
 if existing is null then execute 'select vault.create_secret($1,$2)' using target||'/functions/v1/attendance-maintenance','attendance_maintenance_url';
 else execute 'select vault.update_secret($1,$2)' using existing,target||'/functions/v1/attendance-maintenance'; end if;
 existing:=null;
 execute 'select id from vault.decrypted_secrets where name=$1' into existing using 'attendance_maintenance_secret_key';
 if existing is null then execute 'select vault.create_secret($1,$2)' using server_key,'attendance_maintenance_secret_key';
 else execute 'select vault.update_secret($1,$2)' using existing,server_key; end if;
 execute 'select cron.schedule($1,$2,$3)' into job using 'chkdoor-attendance-maintenance','*/5 * * * *','select public.dispatch_attendance_maintenance();';
 return jsonb_build_object('configured',true,'job_id',job,'schedule','*/5 * * * *');
end $$;

create function public.attendance_scheduler_health() returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare job jsonb; dispatches jsonb;
begin
 if to_regclass('cron.job') is not null then execute 'select jsonb_build_object(''active'',active,''schedule'',schedule) from cron.job where jobname=$1' into job using 'chkdoor-attendance-maintenance'; end if;
 if to_regclass('net._http_response') is not null then
 execute 'select coalesce(jsonb_agg(to_jsonb(x) order by x.slot desc),''[]''::jsonb) from (select d.slot,d.created_at,coalesce(d.http_status,r.status_code) as http_status,coalesce(d.completed_at,r.created) as completed_at,coalesce(d.failed,r.timed_out or r.error_msg is not null or r.status_code not between 200 and 299) as failed from public.attendance_schedule_dispatches d left join net._http_response r on r.id=d.request_id order by d.slot desc limit 20) x' into dispatches;
 else select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into dispatches from (select slot,created_at,http_status,completed_at,failed from public.attendance_schedule_dispatches order by slot desc limit 20) x; end if;
 return jsonb_build_object('job',job,'dispatches',dispatches);
end $$;
revoke all on function public.dispatch_attendance_maintenance(),public.configure_attendance_scheduler(text,text),public.attendance_scheduler_health() from public,anon,authenticated;
grant execute on function public.dispatch_attendance_maintenance(),public.configure_attendance_scheduler(text,text),public.attendance_scheduler_health() to service_role;
notify pgrst,'reload schema';
commit;
