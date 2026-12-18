import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Panel superuser, lote 1 (decisión de Jony, 18 dic 2026): /superuser es
// alias de /plataforma y desde ahí entra a la empresa del cliente en modo
// soporte visible, temporal y auditado, sin volverse miembro.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/App.tsx');
const platform = read('src/views/PlatformAdminView.tsx');
const migration = read('supabase/migrations/20261218140000_platform_support_access.sql');

test('/superuser is an alias of the platform panel, /plataforma still works', () => {
  assert.match(app, /PLATFORM_PATHS = \["\/plataforma", "\/superuser"\]/);
  assert.match(app, /PLATFORM_PATHS\.includes\(window\.location\.pathname\)/);
  assert.match(app, /Acceso restringido/);
});

test('support entry asks a reason and calls the protected RPC', () => {
  assert.match(platform, /Entrar en modo soporte/);
  assert.match(platform, /Motivo del soporte/);
  assert.match(platform, /rpc\('platform_start_support'/);
  assert.match(platform, /onEnterSupport\(\{organizationId:data\.organization_id/);
});

test('support mode is visible on screen with a way out', () => {
  assert.match(app, /Modo soporte: \{support\.organizationName\}/);
  assert.match(app, /Salir del modo soporte/);
  assert.match(app, /rpc\("platform_end_support"\)/);
  assert.match(app, /window\.history\.pushState\(null, "", "\/superuser"\)/);
});

test('support does not persist as the selected company', () => {
  assert.match(app, /selectedId !== support\?\.organizationId/);
  assert.match(app, /disabled=\{Boolean\(support\)\}/);
});

test('only platform admins can open support, with reason and expiry', () => {
  assert.match(migration, /create function public\.platform_start_support/);
  assert.match(migration, /perform public\.require_platform_admin\(\)/);
  assert.match(migration, /length\(trim\(support_reason\)\) not between 5 and 1000/);
  assert.match(migration, /now\(\) \+ interval '2 hours'/);
});

test('entry and exit are audited', () => {
  assert.match(migration, /'support_enter'/);
  assert.match(migration, /'support_exit'/);
  assert.match(migration, /insert into public\.platform_audit/);
  assert.match(platform, /support_enter:'Entrada en modo soporte'/);
  assert.match(platform, /support_exit:'Salida de modo soporte'/);
});

test('tenant access needs an active session for that exact company', () => {
  assert.match(migration, /create function public\.has_platform_support/);
  assert.match(migration, /s\.ended_at is null/);
  assert.match(migration, /s\.expires_at > now\(\)/);
  assert.match(migration, /or public\.has_platform_support\(target_org_id\)/);
});

test('support cannot change company members or leave permanent access', () => {
  assert.match(migration, /create function public\.is_org_admin_member/);
  assert.match(migration, /role <> 'owner' and public\.is_org_admin_member\(organization_id\)/);
  assert.doesNotMatch(migration, /insert into public\.organization_members/);
  assert.doesNotMatch(migration, /delete from public\.organizations/);
});

test('old SPEI labels are cleaned, history stays readable', () => {
  assert.doesNotMatch(platform, /SPEI/);
  assert.match(platform, /Pago manual confirmado \(histórico\)/);
});
