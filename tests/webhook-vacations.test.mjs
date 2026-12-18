import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac,webcrypto} from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';
import {parseAttendanceCommand} from '../supabase/functions/_shared/attendance-command.ts';
import {checkConfirmation,commandHelp,formatWorkerEntry,formatWorkerRecords} from '../supabase/functions/_shared/whatsapp-responses.ts';
import {normalizePhoneNumber} from '../src/lib/utils.ts';
function setup({result={status:'ask_start'},fails=false}={}) {
 const calls=[];const sends=[];const punches=[];const handled=new Set();
 const employee={id:'employee',organization_id:'company',name:'Worker',active:true,phone:'525500000001',whatsapp_opt_in_at:'2026-12-01T12:00:00Z'};
 const db={from(table){const q={select(){return q;},eq(key,value){q[key]=value;return q;},insert(row){if(table==='clock_entries')punches.push(row);q.row=row;return q;},
  async maybeSingle(){if(table==='employees')return {data:employee,error:null};if(table==='whatsapp_help_receipts')return {data:handled.has(q.provider_message_id)?{provider_message_id:q.provider_message_id}:null,error:null};return {data:null,error:null};},
  async single(){return {data:{id:'event'},error:null};},async upsert(){return {error:null};},
 };return q;},async rpc(name,input){calls.push({name,input});if(name==='resolve_whatsapp_employee')return {data:{status:'found',employee},error:null};if(name==='whatsapp_worker_records')return {data:{status:'unhandled'},error:null};if(fails)return {data:null,error:{message:'offline'}};handled.add(input.provider_event);return {data:result,error:null};}};
 const source=readFileSync(new URL('../supabase/functions/whatsapp-webhook/index.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export default {','globalThis.app = {');
 const context=vm.createContext({Request,Response,URL,AbortSignal,TextEncoder,TextDecoder,Uint8Array,crypto:webcrypto,parseAttendanceCommand,checkConfirmation,commandHelp,formatWorkerEntry,formatWorkerRecords,normalizePhoneNumber,
  console:{error(){},info(){}},withSupabase(_config,handler){return handler;},Deno:{env:{get(name){return {META_APP_SECRET:'secret',WHATSAPP_ACCESS_TOKEN:'token',WHATSAPP_PHONE_NUMBER_ID:'sender'}[name];}}},
  fetch:async(_url,options)=>{sends.push(JSON.parse(options.body));return Response.json({messages:[{id:'reply'}]});},
 });vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText,context);
 return {calls,sends,punches,run:async(command,id='message')=>{
  const body=JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:'sender'},messages:[{id,from:'525500000001',timestamp:'1794142800',text:{body:command}}]}}]}]});
  const signature=createHmac('sha256','secret').update(body).digest('hex');
  return context.app.fetch(new Request('https://example.test',{method:'POST',body,headers:{'x-hub-signature-256':`sha256=${signature}`}}),{supabaseAdmin:db});
 }};
}
test('VACACIONES starts a date conversation without recording a punch',async()=>{const app=setup();assert.equal((await app.run('vacaciones')).status,200);assert.equal(app.calls[0].name,'whatsapp_vacation_request');assert.equal(app.calls[0].input.target_employee,'employee');assert.equal(app.calls[0].input.sender_phone,'525500000001');assert.match(app.sends[0].text.body,/DD\/MM\/AAAA/);assert.equal(app.punches.length,0);});
test('a company suffix applies to date replies and keeps the resolved employee',async()=>{const app=setup();await app.run('VACACIONES #AAAA0001');assert.equal(app.calls[1].input.message_body,'VACACIONES');assert.equal(app.calls[1].input.target_employee,'employee');assert.match(app.sends[0].text.body,/#AAAA0001/);assert.equal(app.punches.length,0);});
test('a date reply asks the end date using the retained start',async()=>{const app=setup({result:{status:'ask_end',starts_on:'2026-11-16'}});await app.run('16/11/2026');assert.match(app.sends[0].text.body,/2026-11-16/);assert.match(app.sends[0].text.body,/terminan/);assert.equal(app.punches.length,0);});
test('submission confirmation explicitly says pending and not approved',async()=>{const app=setup({result:{status:'submitted',starts_on:'2026-11-16',ends_on:'2026-11-20',days:5}});await app.run('VACACIONES 16/11/2026 AL 20/11/2026');assert.match(app.sends[0].text.body,/pendiente de autorización/);assert.match(app.sends[0].text.body,/todavía no está aprobada/);assert.equal(app.punches.length,0);});
test('provider retry never sends a second vacation confirmation',async()=>{const app=setup();await app.run('VACACIONES');await app.run('VACACIONES');assert.equal(app.calls.length,1);assert.equal(app.sends.length,1);});
test('request storage failure asks Meta to retry and sends no success',async()=>{const app=setup({fails:true});assert.equal((await app.run('VACACIONES')).status,503);assert.equal(app.sends.length,0);assert.equal(app.punches.length,0);});
test('cancel only ends capture and does not claim to withdraw a submitted request',async()=>{const app=setup({result:{status:'cancelled'}});await app.run('CANCELAR');assert.match(app.sends[0].text.body,/solicitudes ya enviadas no cambian/);});
test('invalid dates and unavailable plans never look approved',async()=>{for(const status of ['invalid_dates','unavailable','conflict']){const app=setup({result:{status}});assert.equal((await app.run('VACACIONES')).status,200);assert.equal(app.punches.length,0);assert.equal(app.sends.length,1);assert.doesNotMatch(app.sends[0].text.body,/tu solicitud.*aprobada/);}});
