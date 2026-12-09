import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac,webcrypto} from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';
import {parseAttendanceCommand} from '../supabase/functions/_shared/attendance-command.ts';
import {checkConfirmation,commandHelp} from '../supabase/functions/_shared/whatsapp-responses.ts';
import {normalizePhoneNumber} from '../src/lib/utils.ts';
function setup({resolverFails=false,consented=true}={}) {
 const entries=[];const sends=[];const receipts=new Set();const stored=new Set();let singleActive=false;
 const employees={AAAA0001:{id:'employee-a',organization_id:'company-a',name:'Worker A',phone:'525500000001',active:true,whatsapp_opt_in_at:consented?'2026-12-01T12:00:00Z':null},BBBB0002:{id:'employee-b',organization_id:'company-b',name:'Worker B',phone:'525500000001',active:true,whatsapp_opt_in_at:consented?'2026-12-01T12:00:00Z':null}};
 const db={from(table){
  const q={select(){return q;},eq(key,value){q[key]=value;return q;},is(){q.noConsentFilter=true;return q;},limit(){return q;},insert(row){q.row=row;return q;},
   async maybeSingle(){
    if(table==='employees')return q.noConsentFilter?(!consented?{data:employees.BBBB0002,error:null}:{data:null,error:null}):singleActive?{data:employees.BBBB0002,error:null}:{data:null,error:{code:'PGRST116'}};
    if(table==='whatsapp_help_receipts')return {data:receipts.has(q.provider_message_id)?{provider_message_id:q.provider_message_id}:null,error:null};
    if(table==='clock_entries')return {data:stored.has(q.provider_message_id)?{id:'existing'}:null,error:null};
    if(table==='whatsapp_phone_opt_outs')return {data:null,error:null};
    return {data:{name:q.id==='company-b'?'Company B':'Company A',time_zone:'America/Mexico_City'},error:null};
   },
   async single(){
    if(table==='whatsapp_help_receipts'){if(receipts.has(q.row.provider_message_id))return {error:{code:'23505'}};receipts.add(q.row.provider_message_id);return {data:q.row,error:null};}
    if(table==='clock_entries'){if(stored.has(q.row.provider_message_id))return {error:{code:'23505'}};stored.add(q.row.provider_message_id);entries.push(q.row);return {data:{id:`saved-${entries.length}`},error:null};}
    return {data:{id:'event'},error:null};
   },async upsert(){return {error:null};},
  };return q;
 },async rpc(name,input){
  assert.equal(name,'resolve_whatsapp_employee');if(resolverFails)return {data:null,error:{message:'offline'}};
  if(input.phone_input!=='525500000001')return {data:{status:'not_found'},error:null};
  const employee=input.company_code?employees[input.company_code]:singleActive?employees.BBBB0002:null;
  return {data:employee?{status:'found',employee}:{status:'choose_company',choices:[{name:'Company A',code:'AAAA0001'},{name:'Company B',code:'BBBB0002'}],total:2},error:null};
 }};
 const source=readFileSync(new URL('../supabase/functions/whatsapp-webhook/index.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export default {','globalThis.app = {');
 const context=vm.createContext({Request,Response,URL,AbortSignal,TextEncoder,TextDecoder,Uint8Array,crypto:webcrypto,parseAttendanceCommand,checkConfirmation,commandHelp,normalizePhoneNumber,
  console:{error(){},info(){}},withSupabase(_config,handler){return handler;},Deno:{env:{get(name){return {META_APP_SECRET:'secret',WHATSAPP_ACCESS_TOKEN:'token',WHATSAPP_PHONE_NUMBER_ID:'sender'}[name];}}},
  fetch:async(_url,options)=>{sends.push(JSON.parse(options.body));return Response.json({messages:[{id:`reply-${sends.length}`}]});},
 });
 vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText,context);
 return {entries,sends,setSingleActive(){singleActive=true;},run:async(command,id='event',from='525500000001')=>{
  const body=JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:'sender'},messages:[{id,from,timestamp:'1794052800',text:{body:command}}]}}]}]});
  const signature=createHmac('sha256','secret').update(body).digest('hex');
  return context.app.fetch(new Request('https://example.test',{method:'POST',body,headers:{'x-hub-signature-256':`sha256=${signature}`}}),{supabaseAdmin:db});
 }};
}
test('an ambiguous phone gets company instructions and no clock entry',async()=>{const app=setup();const response=await app.run('ENTRADA');assert.equal(response.status,200);assert.equal((await response.json()).messages[0].status,'company_required');assert.equal(app.entries.length,0);assert.match(app.sends[0].text.body,/#AAAA0001/);assert.match(app.sends[0].text.body,/#BBBB0002/);});
test('an ambiguous phone without consent gets no company prompt',async()=>{const app=setup({consented:false});const response=await app.run('ENTRADA');assert.equal(response.status,200);assert.equal((await response.json()).messages[0].reason,'consent_required');assert.equal(app.entries.length,0);assert.equal(app.sends.length,0);});
test('explicit company code writes only to that employee and company',async()=>{const app=setup();assert.equal((await app.run('ENTRADA #bbbb0002')).status,200);assert.equal(app.entries.length,1);assert.equal(app.entries[0].organization_id,'company-b');assert.equal(app.entries[0].employee_id,'employee-b');assert.match(app.sends[0].text.body,/Empresa: Company B/);});
test('unpaid pause semantics survive a company suffix',async()=>{const app=setup();await app.run('PAUSA LIBRE #AAAA0001');assert.equal(app.entries[0].type,'break_start');assert.equal(app.entries[0].break_paid,false);assert.equal(app.entries[0].organization_id,'company-a');});
test('wrong or malformed codes never choose a default company',async()=>{for(const command of ['ENTRADA #CCCC9999','ENTRADA #BAD']){const app=setup();await app.run(command);assert.equal(app.entries.length,0);}});
test('knowing a company code does not enroll another phone',async()=>{const app=setup();await app.run('ENTRADA #AAAA0001','event','525500000002');assert.equal(app.entries.length,0);assert.equal(app.sends.length,0);});
test('company prompts are sent once and cannot become retroactive starts',async()=>{const app=setup();await app.run('ENTRADA');app.setSingleActive();const retry=await app.run('ENTRADA');assert.equal((await retry.json()).messages[0].status,'duplicate');assert.equal(app.sends.length,1);assert.equal(app.entries.length,0);});
test('replayed selected-company event cannot create a second check-in',async()=>{const app=setup();await app.run('ENTRADA #BBBB0002');await app.run('ENTRADA #BBBB0002');assert.equal(app.entries.length,1);assert.equal(app.sends.length,1);});
test('a phone can explicitly record independent companies with distinct events',async()=>{const app=setup();await app.run('ENTRADA #AAAA0001','event-a');await app.run('ENTRADA #BBBB0002','event-b');assert.deepEqual(app.entries.map(row=>row.organization_id),['company-a','company-b']);});
test('resolver outage is retryable and sends no misleading prompt',async()=>{const app=setup({resolverFails:true});assert.equal((await app.run('ENTRADA')).status,503);assert.equal(app.entries.length,0);assert.equal(app.sends.length,0);});
