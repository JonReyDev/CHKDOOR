import { isValidMexicanPhone, normalizePhoneNumber } from "../src/lib/utils.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

function setup(env = {}, metaPayload = { messages: [{ id: "wamid.outbound" }] }) {
  const rows = [];
  const sends = [];
  const query = (table) => ({
    select() { return this; },
    eq() { return this; },
    async maybeSingle() {
      if (table === 'organization_members') return { data: { role: 'admin' }, error: null };
      if (table === 'whatsapp_phone_opt_outs') return { data: env.optedOut ? { phone_key: '525512345678' } : null, error: null };
      return { data: { time_zone: 'America/Mexico_City' }, error: null };
    },
    async single() {
      return { data: { id: 'employee', name: 'Junito Perez', phone: '525512345678', active: true, whatsapp_opt_in_at: env.employeeConsented === false ? null : '2026-12-01T12:00:00Z' }, error: null };
    },
    async upsert(row) { rows.push({ table, row }); return { error: null }; },
  });
  let source = readFileSync(new URL('../supabase/functions/whatsapp-send-welcome/index.ts', import.meta.url), 'utf8')
    .replace('import { withSupabase } from "npm:@supabase/server@1";', 'const withSupabase = (_config, handler) => handler;')
    .replace('export default {', 'globalThis.app = {');
  source = source.replace(/^import .* from "\.\.\/\.\.\/\.\.\/src\/lib\/utils\.ts";\r?\n/m, "");
 const shared = readFileSync(new URL('../supabase/functions/_shared/whatsapp-template.ts', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '').replace('const json =', 'const templateJson =').replace(/(?<!\.)\bjson\(/g, 'templateJson(');
 source = shared + '\n' + source.replace(/^import .*whatsapp-template.*;\r?\n/m, '');
 source = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const context = vm.createContext({isValidMexicanPhone, normalizePhoneNumber,
    Request,
    Response,
    AbortSignal,
    console: { error() {} },
    Deno: { env: { get(name) { return {
      WHATSAPP_ACCESS_TOKEN: 'server-token',
      WHATSAPP_PHONE_NUMBER_ID: 'configured-number',
      ...env,
    }[name]; } } },
    fetch: async (url, options) => { sends.push({ url, body: JSON.parse(options.body) }); return Response.json(metaPayload); },
  });
  vm.runInContext(source, context);
  const supabase = { from: query };
  return {
    rows,
    sends,
    run: () => context.app.fetch(new Request('https://test.invalid', {
      method: 'POST',
      body: JSON.stringify({ employeeId: 'employee', organizationId: 'org' }),
    }), { userClaims: { id: 'user' }, supabase, supabaseAdmin: { from: query } }),
  };
}

test('accepted welcome message is recorded for delivery tracking', async () => {
  const app = setup();
  const response = await app.run();
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(await response.text()), {
    sent: true,
    messageId: 'wamid.outbound',
    recipient: '525512345678',
    action: 'welcome',
  });
  assert.equal(app.rows[0].table, 'whatsapp_outbound_messages');
  assert.equal(app.rows[0].row.message_id, 'wamid.outbound');
  assert.equal(app.rows[0].row.organization_id, 'org');
  assert.equal(app.rows[0].row.employee_id, 'employee');
});

test('welcome uses the configured sender and approved-template structure with employee name', async () => {
 const app=setup();
 await app.run();
 assert.match(app.sends[0].url,/configured-number\/messages$/);
 assert.match(app.sends[0].url,/graph\.facebook\.com\/v27\.0\//);
 assert.equal(app.sends[0].body.to,'525512345678');
 assert.equal(app.sends[0].body.type,'template');
 assert.equal(app.sends[0].body.template.name,'chkdoor_bienvenida');
 assert.equal(app.sends[0].body.template.language.code,'es_MX');
 assert.equal(app.sends[0].body.template.components[0].parameters[0].text,'Junito Perez');
});


test('named welcome includes the exact configured parameter name', async () => {
  const app = setup({ WHATSAPP_WELCOME_TEMPLATE_PARAMETER_NAMES: 'nombre_empleado' });
  assert.equal((await app.run()).status, 200);
  assert.deepEqual(app.sends[0].body.template.components[0].parameters, [
    { type: 'text', text: 'Junito Perez', parameter_name: 'nombre_empleado' },
  ]);
});

test('positional welcome omits parameter_name', async () => {
  const app = setup();
  await app.run();
  assert.equal('parameter_name' in app.sends[0].body.template.components[0].parameters[0], false);
});

for (const names of ['', 'nombre,', 'nombre,apellido', '{{nombre}}']) {
  test(`invalid template parameter configuration blocks sending: ${JSON.stringify(names)}`, async () => {
    const app = setup({ WHATSAPP_WELCOME_TEMPLATE_PARAMETER_NAMES: names });
    assert.equal((await app.run()).status, 503);
    assert.equal(app.sends.length, 0);
    assert.equal(app.rows.length, 0);
  });
}


test('header-only named welcome sends employee name in header and omits body', async () => {
  const app = setup({
    WHATSAPP_WELCOME_TEMPLATE_HEADER_PARAMETER_NAME: 'name',
    WHATSAPP_WELCOME_TEMPLATE_PARAMETER_NAMES: '',
  });
  assert.equal((await app.run()).status, 200);
  assert.deepEqual(app.sends[0].body.template.components, [
    { type: 'header', parameters: [{ type: 'text', text: 'Junito Perez', parameter_name: 'name' }] },
  ]);
});

test('welcome can supply both named header and named body', async () => {
  const app = setup({
    WHATSAPP_WELCOME_TEMPLATE_HEADER_PARAMETER_NAME: 'name',
    WHATSAPP_WELCOME_TEMPLATE_PARAMETER_NAMES: 'name',
  });
  assert.equal((await app.run()).status, 200);
  const components = app.sends[0].body.template.components;
  assert.equal(components.length, 2);
  assert.equal(components[0].type, 'header');
  assert.equal(components[0].parameters[0].parameter_name, 'name');
  assert.equal(components[1].type, 'body');
  assert.equal(components[1].parameters[0].parameter_name, 'name');
});

test('invalid header variable blocks sending', async () => {
  const app = setup({ WHATSAPP_WELCOME_TEMPLATE_HEADER_PARAMETER_NAME: '{{name}}' });
  assert.equal((await app.run()).status, 503);
  assert.equal(app.sends.length, 0);
});


test('template acceptance without a provider ID is never reported as sent', async () => {
  const app = setup({}, {});
  const response = await app.run();
  assert.equal(response.status, 502);
  assert.equal((await response.json()).sent, false);
  assert.equal(app.rows.length, 0);
});

test('welcome is blocked when the employee has no recorded opt-in', async () => {
  const app = setup({ employeeConsented: false });
  const response = await app.run();
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "No hay consentimiento de WhatsApp registrado para este empleado.");
  assert.equal(app.sends.length, 0);
});

test('welcome is blocked after a phone-level opt-out', async () => {
  const app = setup({ optedOut: true });
  const response = await app.run();
  assert.equal(response.status, 403);
  assert.equal(app.sends.length, 0);
});
