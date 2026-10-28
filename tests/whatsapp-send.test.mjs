import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

function setup() {
  const rows = [];
  const query = (table) => ({
    select() { return this; },
    eq() { return this; },
    async maybeSingle() {
      return { data: table === 'organization_members' ? { role: 'admin' } : { time_zone: 'America/Mexico_City' }, error: null };
    },
    async single() {
      return { data: { id: 'employee', name: 'Junito Perez', phone: '525512345678', active: true }, error: null };
    },
    async upsert(row) { rows.push({ table, row }); return { error: null }; },
  });
  let source = readFileSync(new URL('../supabase/functions/whatsapp-send-welcome/index.ts', import.meta.url), 'utf8')
    .replace('import { withSupabase } from "npm:@supabase/server@1";', 'const withSupabase = (_config, handler) => handler;')
    .replace('export default {', 'globalThis.app = {');
  source = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const context = vm.createContext({
    Request,
    Response,
    AbortSignal,
    console: { error() {} },
    Deno: { env: { get(name) { return {
      WHATSAPP_ACCESS_TOKEN: 'server-token',
      WHATSAPP_PHONE_NUMBER_ID: 'configured-number',
    }[name]; } } },
    fetch: async () => Response.json({ messages: [{ id: 'wamid.outbound' }] }),
  });
  vm.runInContext(source, context);
  const supabase = { from: query };
  return {
    rows,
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
