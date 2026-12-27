import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { detectIncidents } from '../src/lib/incidents.ts';

function setup({ stale = false, sendFails = false, trackingFails = false, premium = true, reminderClaimFails = false } = {}) {
  const calls = [];
  const diagnostics = [];
  const jobs = [{ incident_id: 'incident', organization_id: 'org' }];
  const db = {
    from(table) {
      const q = { select() { return q; }, order() { return q; }, range() { return Promise.resolve({ data: [{id:'org'}], error:null }); },
        update(row) { calls.push({ table, row }); return q; }, eq() { return q; },
        then(resolve) { return Promise.resolve({ error: trackingFails ? { message:'offline' } : null }).then(resolve); } };
      return q;
    },
    async rpc(name, input) {
      calls.push({ name, input });
      if (name === 'billing_entitlement') return { data: { premium }, error: null };
      if (name === 'attendance_snapshot') return { data: { revision: '5', now: '2026-11-05T18:00:00-06:00', time_zone: 'America/Mexico_City', employees: [{id:'e',active:true,hired_on:'2026-11-05'}], entries:[], schedules:[{name:'A',weekday:4,starts_at:'08:00',ends_at:'16:00',grace_minutes:10,active:true}],assignments:[],incidents:[] }, error:null };
      if (name === 'sync_attendance_incidents') return { error: stale ? { message:'stale' } : null };
      if (name === 'claim_incident_notifications') return { data: jobs.splice(0), error:null };
      if (name === 'claim_check_in_reminders') return reminderClaimFails
        ? { data: null, error: { code: '42702', message: 'ambiguous employee_id' } }
        : { data: [], error:null };
      throw new Error(`Unexpected RPC ${name}`);
    },
  };
  let source = readFileSync(new URL('../supabase/functions/attendance-maintenance/index.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export default {','globalThis.app = {');
  source = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  const context = vm.createContext({ Response, Request, detectIncidents, console: { error: (...args) => diagnostics.push(args) },
    withSupabase(_config, handler) { return handler; },
    async sendAttendanceMessage(_ctx, input) { calls.push({ send: input }); if (sendFails) throw new Error('timeout'); return Response.json({sent:true,messageId:'wamid.sent'}); },
  });
  vm.runInContext(source,context);
  return { calls, diagnostics, run: (method='POST') => context.app.fetch(new Request('https://test.invalid',{method}),{supabaseAdmin:db}) };
}

test('scheduled detection synchronizes its revision and tracks a claimed notification', async () => {
  const app=setup(); const response=await app.run();
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{processed:1,sent:1,failedNotifications:0,remindersSent:0,failedReminders:0,failedOrganizations:[]});
  const sync=app.calls.find((c)=>c.name==='sync_attendance_incidents');
  assert.equal(sync.input.expected_revision,'5');
  assert.equal(sync.input.desired[0].incident_type,'missing_check_in');
  assert.equal(app.calls.find((c)=>c.table==='incident_notification_jobs').row.state,'sent');
  await app.run();
  assert.equal(app.calls.filter((c)=>c.send).length,1);
});
test('stale detection returns a retryable failure without skipping existing queued jobs', async () => {
  const app=setup({stale:true}); const response=await app.run();
  assert.equal(response.status,503);
  assert.deepEqual((await response.json()).failedOrganizations,['org']);
  assert.equal(app.calls.filter((c)=>c.send).length,1);
});
test('ambiguous Meta timeout is marked failed and never automatically resent', async () => {
  const app=setup({sendFails:true});
  assert.equal((await app.run()).status,200);
  assert.equal(app.calls.find((c)=>c.table==='incident_notification_jobs').row.state,'failed');
  await app.run();
  assert.equal(app.calls.filter((c)=>c.send).length,1);
});
test('queue persistence failures are visible to the scheduler', async () => {
  const app=setup({trackingFails:true});
  assert.equal((await app.run()).status,503);
});
test('reminder claim errors are visible to the scheduler', async () => {
  const app=setup({reminderClaimFails:true});
  const response=await app.run();
  assert.equal(response.status,503);
  const body=await response.json();
  assert.match(body.error,/reclamar los recordatorios/);
  assert.equal(body.stage,'claim_check_in_reminders');
  assert.equal(body.code,'42702');
  assert.equal(app.diagnostics[0][0],'attendance_maintenance_database_failure');
});
test('GET cannot generate attendance or contact Meta', async () => {
  const app=setup();
  assert.equal((await app.run('GET')).status,405);
  assert.equal(app.calls.length,0);
});

test('basic accounts do not generate automatic premium incidents', async () => {
 const app=setup({premium:false}); await app.run();
 assert.equal(app.calls.filter(c=>c.name==='attendance_snapshot').length,0);
});
