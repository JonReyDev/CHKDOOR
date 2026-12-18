-- Support mode for the platform administrator (Jony's decision, 18 Dec 2026):
-- from /superuser he can enter a client company to fix problems, as that
-- company's admin, without becoming a member of it.
--
-- Safety shape:
-- - Only accounts in platform_admins can open a support session, always with
--   a written reason, for ONE company at a time, expiring after 2 hours.
-- - Every entry and exit is written to platform_audit.
-- - Tenant access still flows through is_org_member/is_org_admin; those
--   helpers now also accept an active support session for that exact
--   company. Without a session, a platform admin sees zero companies,
--   exactly as before. Client RLS is not loosened for anyone else.
-- - Support is operational, not ownership: changing company members still
--   requires real membership, and archive/delete still requires the owner
--   (manage_organization checks created_by), so support cannot leave a
--   permanent access behind or erase a company.
-- No data is deleted or altered by this migration.

create table public.platform_support_sessions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 actor_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check (length(trim(reason)) between 5 and 1000),
 started_at timestamptz not null default now(),
 expires_at timestamptz not null,
 ended_at timestamptz
);
create index platform_support_sessions_actor_open
 on public.platform_support_sessions(actor_id, started_at desc)
 where ended_at is null;
alter table public.platform_support_sessions enable row level security;
revoke all on public.platform_support_sessions from public, anon, authenticated;

-- True only while this platform admin holds an open, unexpired support
-- session for this exact company.
create function public.has_platform_support(target_org_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public as $$
 select exists (
  select 1
  from public.platform_admins a
  join public.platform_support_sessions s on s.actor_id = a.user_id
  where a.user_id = (select auth.uid())
    and s.organization_id = target_org_id
    and s.ended_at is null
    and s.expires_at > now()
 )
$$;

-- Real membership, without support. Used where support must not act:
-- managing who belongs to the company.
create function public.is_org_admin_member(target_org_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public as $$
 select exists (
  select 1
  from public.organization_members m
  where m.organization_id = target_org_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner', 'admin')
 )
$$;

-- Same helpers every tenant policy already uses, now support-aware.
create or replace function public.is_org_member(target_org_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public as $$
 select exists (
  select 1
  from public.organization_members m
  where m.organization_id = target_org_id
    and m.user_id = (select auth.uid())
 ) or public.has_platform_support(target_org_id)
$$;

create or replace function public.is_org_admin(target_org_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public as $$
 select public.is_org_admin_member(target_org_id)
     or public.has_platform_support(target_org_id)
$$;

-- Membership changes stay with real company admins/owners. A support
-- session can operate the company but cannot add, change or remove the
-- people who belong to it.
drop policy if exists organization_members_insert_owner_or_admin on public.organization_members;
create policy organization_members_insert_owner_or_admin
 on public.organization_members for insert to authenticated
 with check (
  (user_id = (select auth.uid()) and role = 'owner' and exists (
   select 1 from public.organizations o
   where o.id = organization_id and o.created_by = (select auth.uid())
  ))
  or (role <> 'owner' and public.is_org_admin_member(organization_id))
 );
drop policy if exists organization_members_update_admin on public.organization_members;
create policy organization_members_update_admin
 on public.organization_members for update to authenticated
 using (public.is_org_admin_member(organization_id) and role <> 'owner')
 with check (public.is_org_admin_member(organization_id) and role <> 'owner');
drop policy if exists organization_members_delete_admin on public.organization_members;
create policy organization_members_delete_admin
 on public.organization_members for delete to authenticated
 using (public.is_org_admin_member(organization_id) and role <> 'owner');

-- Open support for one company. Any previous open session for this admin
-- is closed first (and audited), so support is never in two companies.
create function public.platform_start_support(target_org uuid, support_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
 company public.organizations;
 previous public.platform_support_sessions;
 session_row public.platform_support_sessions;
begin
 perform public.require_platform_admin();
 if support_reason is null or length(trim(support_reason)) not between 5 and 1000 then
  raise exception 'Indica el motivo del soporte (5 a 1,000 caracteres).';
 end if;
 select * into company from public.organizations where id = target_org;
 if not found then raise exception 'Empresa no encontrada'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 11));
 for previous in
  select * from public.platform_support_sessions
  where actor_id = auth.uid() and ended_at is null
  for update
 loop
  update public.platform_support_sessions set ended_at = now() where id = previous.id;
  insert into public.platform_audit(organization_id, actor_id, action, reason, details)
  values (previous.organization_id, auth.uid(), 'support_exit',
          'Cierre automático al abrir soporte en otra empresa',
          jsonb_build_object('session_id', previous.id, 'auto_closed', true));
 end loop;
 insert into public.platform_support_sessions(organization_id, actor_id, reason, expires_at)
 values (target_org, auth.uid(), trim(support_reason), now() + interval '2 hours')
 returning * into session_row;
 insert into public.platform_audit(organization_id, actor_id, action, reason, details)
 values (target_org, auth.uid(), 'support_enter', trim(support_reason),
         jsonb_build_object('session_id', session_row.id, 'expires_at', session_row.expires_at));
 return jsonb_build_object(
  'session_id', session_row.id,
  'organization_id', company.id,
  'organization_name', company.name,
  'expires_at', session_row.expires_at
 );
end $$;

-- Close every open support session for this admin (including expired ones
-- that were never closed) and audit each exit.
create function public.platform_end_support()
returns boolean language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
 open_session public.platform_support_sessions;
 closed_any boolean := false;
begin
 perform public.require_platform_admin();
 for open_session in
  select * from public.platform_support_sessions
  where actor_id = auth.uid() and ended_at is null
  for update
 loop
  update public.platform_support_sessions set ended_at = now() where id = open_session.id;
  insert into public.platform_audit(organization_id, actor_id, action, reason, details)
  values (open_session.organization_id, auth.uid(), 'support_exit',
          'Salida de modo soporte',
          jsonb_build_object('session_id', open_session.id,
                             'expired', open_session.expires_at <= now()));
  closed_any := true;
 end loop;
 return closed_any;
end $$;

-- The caller's current support session, or null. Non-admins get null,
-- never an error that leaks anything.
create function public.platform_current_support()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare result jsonb;
begin
 if not public.is_platform_admin() then return null; end if;
 select jsonb_build_object(
  'session_id', s.id,
  'organization_id', o.id,
  'organization_name', o.name,
  'reason', s.reason,
  'expires_at', s.expires_at
 ) into result
 from public.platform_support_sessions s
 join public.organizations o on o.id = s.organization_id
 where s.actor_id = auth.uid()
   and s.ended_at is null
   and s.expires_at > now()
 order by s.started_at desc
 limit 1;
 return result;
end $$;

revoke all on function public.has_platform_support(uuid),
 public.is_org_admin_member(uuid),
 public.platform_start_support(uuid, text),
 public.platform_end_support(),
 public.platform_current_support()
 from public, anon, authenticated;
grant execute on function public.has_platform_support(uuid),
 public.is_org_admin_member(uuid),
 public.platform_start_support(uuid, text),
 public.platform_end_support(),
 public.platform_current_support()
 to authenticated;
-- is_org_member/is_org_admin keep their existing authenticated grant;
-- create or replace preserves it, restated here for clarity.
revoke all on function public.is_org_member(uuid), public.is_org_admin(uuid) from public, anon;
grant execute on function public.is_org_member(uuid), public.is_org_admin(uuid) to authenticated;
