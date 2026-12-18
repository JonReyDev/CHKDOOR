import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac,webcrypto} from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';
import {parseAttendanceCommand} from '../supabase/functions/_shared/attendance-command.ts';
import {checkConfirmation,commandHelp,formatWorkerEntry,formatWorkerRecords} from '../supabase/functions/_shared/whatsapp-responses.ts';
import {normalizePhoneNumber} from '../src/lib/utils.ts';
function setup({result={status:'records',time_zone:'America/Mexico_City',entries:[{type:'in',timestamp:'2026-12-16T14:05:00Z'}]},fails=false}={}) {
 const calls=[];const sends=[];const punches=[];const handled=new Set();
 const employee={id:'employee',organization_id:'company',name:'Worker',active:true,phone:'525500000001',whatsapp_opt_in_at:'2026-12-01T12:00:00Z'};
 const db={from(table){const q={select(){return q;},eq(key,value){q[key]=value;return q;},insert(row){if(table==='clock_entries')punches.push(row);q.row=row;return q;},
  async maybeSingle(){if(table==='employees')return {data:employee,error:null};if(table==='whatsapp_help_receipts')return {data:handled.has(q.provider_message_id)?{provider_message_id:q.provider_message_id}:null,error:null};return {data:null,error:null};},
  async single(){return {data:{id:'event'},error:null};},async upsert(){return {error:null};},
 };return q;},async rpc(name,input){calls.push({name,input});if(name==='resolve_whatsapp_employee')return {data:{status:'found',employee},error:null};if(fails)return {data:null,error:{message:'offline'}};handled.add(input.provider_event);return {data:result,error:null};}};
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
test('MIS REGISTROS lists only own records without recording a punch',async()=>{const app=setup();assert.equal((await app.run('MIS REGISTROS')).status,200);assert.equal(app.calls[0].name,'whatsapp_worker_records');assert.equal(app.calls[0].input.target_employee,'employee');assert.match(app.sends[0].text.body,/Entrada/);assert.match(app.sends[0].text.body,/15 días/);assert.equal(app.punches.length,0);});
test('CORREGIR starts a numbered choice and keeps the company suffix',async()=>{const app=setup({result:{status:'ask_entry',kind:'correction',time_zone:'America/Mexico_City',entries:[{type:'out',timestamp:'2026-12-16T23:30:00Z'}]}});await app.run('CORREGIR #AAAA0001');assert.equal(app.calls[1].input.message_body,'CORREGIR');assert.match(app.sends[0].text.body,/1\. Salida/);assert.match(app.sends[0].text.body,/CANCELAR #AAAA0001/);assert.equal(app.punches.length,0);});
test('submission confirmation says pending, not approved, original kept',async()=>{const app=setup({result:{status:'submitted',kind:'correction',time_zone:'America/Mexico_City',entry:{type:'in',timestamp:'2026-12-16T14:05:00Z'}}});await app.run('Llegué a las 8 y marcó 8:40');assert.match(app.sends[0].text.body,/pendiente de revisión/);assert.match(app.sends[0].text.body,/todavía no está aprobada/);assert.match(app.sends[0].text.body,/original se conserva/);assert.equal(app.punches.length,0);});
test('expired window explains the 15 day limit',async()=>{const app=setup({result:{status:'expired_window'}});await app.run('1');assert.match(app.sends[0].text.body,/15 días/);assert.equal(app.punches.length,0);});
test('unhandled free text falls through to command help with new commands',async()=>{const app=setup({result:{status:'unhandled'}});await app.run('hola');assert.equal(app.calls[0].name,'whatsapp_worker_records');assert.match(app.sends[0].text.body,/MIS REGISTROS/);assert.match(app.sends[0].text.body,/CORREGIR/);assert.equal(app.punches.length,0);});
test('attendance commands never hit the records RPC',async()=>{const app=setup();await app.run('ENTRADA');assert.equal(app.calls.length,0);assert.equal(app.punches.length,1);});
test('provider retry never sends a second records reply',async()=>{const app=setup();await app.run('MIS REGISTROS');await app.run('MIS REGISTROS');assert.equal(app.calls.length,1);assert.equal(app.sends.length,1);});
test('records storage failure asks Meta to retry and sends no success',async()=>{const app=setup({fails:true});assert.equal((await app.run('CORREGIR')).status,503);assert.equal(app.sends.length,0);assert.equal(app.punches.length,0);});
