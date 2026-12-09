import { isValidMexicanPhone, normalizePhoneNumber } from "../src/lib/utils.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

function setup({ optedOut = false, consented = false } = {}) {
  const calls = [];
  const query = (table) => {
    const builder = {
      select() { return builder; },
      eq() { return builder; },
      not() { return builder; },
      limit() { return builder; },
      async upsert() { return { error: null }; },
      async maybeSingle() {
        if (table === 'whatsapp_phone_opt_outs') return { data: optedOut ? { phone_key: '525512345678' } : null, error: null };
        if (table === 'employees') return { data: consented ? { id: 'employee' } : null, error: null };
        return { data: null, error: null };
      },
    };
    return builder;
  };
  let source = readFileSync(new URL('../supabase/functions/whatsapp-launch-test/index.ts', import.meta.url), 'utf8')
    .replace('import { withSupabase } from \'npm:@supabase/server@1\';', 'const withSupabase = (_config, handler) => handler;')
    .replace('export default {', 'globalThis.app = {')
    .replace(/^import .* from '\.\.\/\.\.\/\.\.\/src\/lib\/utils\.ts';\r?\n/m, '');
  const shared = readFileSync(new URL('../supabase/functions/_shared/whatsapp-template.ts', import.meta.url), 'utf8')
    .replace(/^import .*;\r?\n/gm, '')
    .replace(/^export /gm, '')
    .replace('const json =', 'const templateJson =')
    .replace(/(?<!\.)\bjson\(/g, 'templateJson(');
  source = shared + '\n' + source.replace(/^import .*whatsapp-template.*;\r?\n/m, '');
  source = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const context = vm.createContext({
    isValidMexicanPhone,
    normalizePhoneNumber,
    Request,
    Response,
    AbortSignal,
    console: { error() {} },
    Deno: { env: { get(name) { return {
      WHATSAPP_ACCESS_TOKEN: 'server-token',
      WHATSAPP_PHONE_NUMBER_ID: 'configured-number',
    }[name]; } } },
    fetch: async (url) => {
      calls.push(url);
      if (url.includes('?fields=display_phone_number')) return Response.json({ display_phone_number: '525598765432' });
      return Response.json({ messages: [{ id: 'wamid.test' }] });
    },
  });
  vm.runInContext(source, context);
  return {
    calls,
    run: () => context.app.fetch(new Request('https://test.invalid', {
      method: 'POST',
      body: JSON.stringify({ recipient: '525512345678', expectedSender: '525598765432' }),
    }), { supabaseAdmin: { from: query } }),
  };
}

test('launch test never contacts Meta without recorded employee consent', async () => {
  const app = setup();
  assert.equal((await app.run()).status, 403);
  assert.equal(app.calls.length, 0);
});

test('launch test never contacts Meta after a global opt-out', async () => {
  const app = setup({ optedOut: true, consented: true });
  assert.equal((await app.run()).status, 403);
  assert.equal(app.calls.length, 0);
});

test('launch test sends only to a consented, non-opted-out employee', async () => {
  const app = setup({ consented: true });
  assert.equal((await app.run()).status, 200);
  assert.equal(app.calls.length, 2);
});
