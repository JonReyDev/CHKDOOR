import { checkConfirmation, commandHelp, formatWorkerEntry, formatWorkerRecords } from "../supabase/functions/_shared/whatsapp-responses.ts";
import { isValidMexicanPhone, normalizePhoneNumber } from "../src/lib/utils.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {parseAttendanceCommand} from '../supabase/functions/_shared/attendance-command.ts';
import {webcrypto} from 'node:crypto';
const secret='test-signature-secret';
function setup({duplicate=false,insertError=null,sending=false,metaStatus=200,metaCode=131037,trackingError=false,missingMessageId=false,employeeError=null,employeeFound=true,active=true,lookupError=null,consented=true,optedOut=false}={}){
 const inserts=[];const statuses=[];const queried=[];const sends=[];const helpClaims=new Set();const tableInserts=[];const storedMessages=new Map();const rpcCalls=[];
 const client={from(table){
  queried.push(table);
  const q={
   select(){return q;},in(){return q;},not(){return q;},limit(){return q;},eq(key,value){if(key==='provider_message_id')q.providerId=value;return q;},
   insert(row){q.row=row;tableInserts.push({table,row});if(table==='clock_entries')inserts.push(row);if(table==='whatsapp_help_receipts')q.claim=row.provider_message_id;return q;},
   upsert(row){if(table==='whatsapp_outbound_messages')statuses.push(row);return table==='whatsapp_outbound_messages'?Promise.resolve({error:trackingError?{message:'storage unavailable'}:null}):q;},
   async maybeSingle(){
    if(table==='employees')return {data:employeeFound&&!employeeError?{id:'employee',name:'Test',phone:'525500000000',organization_id:'org',active,whatsapp_opt_in_at:consented?'2026-12-01T12:00:00Z':null}:null,error:employeeError};
    if(table==='whatsapp_phone_opt_outs')return {data:optedOut?{phone_key:'525500000000'}:null,error:null};
    if(table==='organizations')return {data:{time_zone:'America/Mexico_City'},error:null};
    return {data:duplicate||storedMessages.has(q.providerId)?{id:'existing'}:null,error:lookupError};
   },
   async single(){
    if(table==='whatsapp_help_receipts'){
     if(helpClaims.has(q.claim))return {data:null,error:{code:'23505'}};
     helpClaims.add(q.claim);return {data:{provider_message_id:q.claim},error:null};
    }
    if(table==='clock_entries'){
     if(insertError)return {data:null,error:insertError};
     if(storedMessages.has(q.row.provider_message_id))return {data:null,error:{code:'23505'}};
     storedMessages.set(q.row.provider_message_id,q.row);
    }
    return {data:{id:'event'},error:null};
   }
  };return q;
 },async rpc(name,args){rpcCalls.push({name,args});return {data:{status:name==='whatsapp_worker_records'?'unhandled':'recorded'},error:null};}};
 let source=readFileSync(new URL('../supabase/functions/whatsapp-webhook/index.ts',import.meta.url),'utf8').replace('import { withSupabase } from "npm:@supabase/server@1";','const withSupabase = (_config, handler) => handler;').replace('import { parseAttendanceCommand } from "../_shared/attendance-command.ts";','').replace('export default {','globalThis.webhook = {');
 source = source.replace(/^import .* from "\.\.\/\.\.\/\.\.\/src\/lib\/utils\.ts";\r?\n/m, "");
 source=source.replace('import { checkConfirmation, commandHelp, formatWorkerEntry, formatWorkerRecords, type WorkerRecordEntry } from "../_shared/whatsapp-responses.ts";','');
 source=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const context=vm.createContext({checkConfirmation,commandHelp,formatWorkerEntry,formatWorkerRecords,AbortSignal,isValidMexicanPhone, normalizePhoneNumber, parseAttendanceCommand,crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Request,Response,URL,console:{error(){},info(){},warn(){}},fetch:async(url,options)=>{sends.push({url,body:JSON.parse(options.body)});return Response.json(metaStatus===200?(missingMessageId?{}:{messages:[{id:'wamid.reply'}]}):{error:{code:metaCode,message:'Simulated provider rejection'}},{status:metaStatus});},Deno:{env:{get(name){return name==='META_APP_SECRET'?secret:{WHATSAPP_ACCESS_TOKEN:sending?'test-token':undefined,WHATSAPP_PHONE_NUMBER_ID:'test-phone'}[name];}}}});
 vm.runInContext(source,context);
 return {handler:(request)=>context.webhook.fetch(request,{supabaseAdmin:client}),inserts,statuses,queried,sends,tableInserts,storedMessages,rpcCalls};
}
async function request(command='PAUSA LIBRE',id='wamid.test',statuses=[],phoneNumberId='test-phone'){
 const body=JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:phoneNumberId},messages:command===null?[]:[{id,from:'525500000000',timestamp:'1792843200',text:{body:command}}],statuses}}]}]});
 return signedBody(body);
}
async function signedBody(body){
 const key=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Buffer.from(await webcrypto.subtle.sign('HMAC',key,new TextEncoder().encode(body))).toString('hex');
 return new Request('https://example.test/webhook',{method:'POST',body,headers:{'x-hub-signature-256':`sha256=${signature}`}});
}
test('invalid signature never reaches employee data',async()=>{const app=setup();const r=await app.handler(new Request('https://example.test/webhook',{method:'POST',body:'{}'}));assert.equal(r.status,401);assert.equal(app.queried.length,0);});
test('signed webhook events for another sender never reach attendance or delivery tables',async()=>{const app=setup();const r=await app.handler(await request('ENTRADA','wamid.foreign',[{id:'wamid.foreign-status',status:'read'}],'different-phone'));assert.equal(r.status,200);assert.deepEqual(app.queried,[]);assert.equal(app.inserts.length,0);assert.equal(app.statuses.length,0);});
test('signed unpaid pause stores exact provider identity and explicit treatment',async()=>{const app=setup();const r=await app.handler(await request());assert.equal(r.status,200);assert.equal(app.inserts[0].type,'break_start');assert.equal(app.inserts[0].break_paid,false);assert.equal(app.inserts[0].provider_message_id,'wamid.test');});
test('default pause counts as work and resume is a distinct event',async()=>{const app=setup();await app.handler(await request('PAUSA'));assert.equal(app.inserts[0].break_paid,true);await app.handler(await request('REANUDAR','wamid.resume'));assert.equal(app.inserts[1].type,'break_end');});
test('meal pauses stop counted time and return resumes the shift',async()=>{const app=setup();await app.handler(await request('COMIDA'));assert.equal(app.inserts[0].type,'break_start');assert.equal(app.inserts[0].break_paid,false);await app.handler(await request('REGRESO','wamid.return'));assert.equal(app.inserts[1].type,'break_end');});
test('provider retries are idempotent',async()=>{const app=setup({duplicate:true});const r=await app.handler(await request('ENTRADA'));assert.equal(r.status,200);assert.equal(app.inserts.length,0);});
test('transient insertion failures trigger a provider retry',async()=>{const app=setup({insertError:{code:'XX000',message:'Temporary DB failure'}});const r=await app.handler(await request('ENTRADA'));assert.equal(r.status,503);});
test('missing provider message ID is never accepted as a clock event',async()=>{const app=setup();const r=await app.handler(await request('ENTRADA',''));assert.equal(r.status,503);assert.equal(app.inserts.length,0);});
test('delivery status webhook persists Meta status and errors by message ID',async()=>{const app=setup();const r=await app.handler(await request(null,undefined,[{id:'wamid.outbound',status:'failed',errors:[{code:131026,title:'Message undeliverable'}]}]));assert.equal(r.status,200);assert.equal(app.statuses[0].message_id,'wamid.outbound');assert.equal(app.statuses[0].status,'failed');assert.equal(app.statuses[0].errors[0].code,131026);});

for (const [command,label,type] of [['ENTRADA','entrada','in'],['SALIDA','salida','out']]) {
 test(`${command} confirms the saved movement to the sender`,async()=>{
  const app=setup({sending:true});
  const response=await app.handler(await request(command));
  const result=await response.json();
  assert.equal(app.inserts[0].type,type);
  assert.equal(result.messages[0].status,'recorded');
  assert.equal(app.sends.length,1);
  assert.equal(app.sends[0].body.to,'525500000000');
  assert.match(app.sends[0].url,/graph\.facebook\.com\/v27\.0\//);
  assert.equal(app.sends[0].body.type,'text');
  assert.match(app.sends[0].body.text.body,new RegExp(`Test, tu ${label} quedó registrada`));
  assert.match(app.sends[0].body.text.body,/24.*oct.*2026/);
 });
}
test('a rejected confirmation preserves the clock entry and exposes its failure',async()=>{
 const app=setup({sending:true,metaStatus:400});
 const response=await app.handler(await request('ENTRADA'));
 const result=await response.json();
 assert.equal(response.status,200);
 assert.equal(app.inserts.length,1);
 assert.equal(result.messages[0].status,'recorded_confirmation_failed');
 assert.equal(result.messages[0].confirmation.code,131037);
});
test('attendance is saved but no reply is sent without recorded consent',async()=>{
 const app=setup({sending:true,consented:false});
 const response=await app.handler(await request('ENTRADA'));
 const result=await response.json();
 assert.equal(app.inserts.length,1);
 assert.equal(app.sends.length,0);
 assert.equal(result.messages[0].status,'recorded_without_whatsapp_reply');
 assert.equal(result.messages[0].confirmation.kind,'consent_required');
});
test('a global opt-out still permits attendance but suppresses its confirmation',async()=>{
 const app=setup({sending:true,optedOut:true});
 const response=await app.handler(await request('ENTRADA'));
 const result=await response.json();
 assert.equal(response.status,200);
 assert.equal(app.inserts.length,1);
 assert.equal(app.sends.length,0);
 assert.equal(result.messages[0].status,'recorded_without_whatsapp_reply');
 assert.equal(result.messages[0].confirmation.kind,'opted_out');
});
test('BAJA records a global phone opt-out and sends one confirmation',async()=>{
 const app=setup({sending:true});
 const response=await app.handler(await request('BAJA','wamid.opt-out'));
 const result=await response.json();
 assert.equal(response.status,200);
 assert.equal(result.messages[0].status,'opted_out');
 assert.equal(app.rpcCalls[0].name,'record_whatsapp_phone_opt_out');
 assert.equal(app.rpcCalls[0].args.sender_phone,'525500000000');
 assert.equal(app.sends.length,1);
 assert.match(app.sends[0].body.text.body,/Registramos tu baja/);
 assert.equal(app.inserts.length,0);
});
test('a retried provider event never sends a second confirmation',async()=>{
 const app=setup({sending:true,duplicate:true});
 await app.handler(await request('SALIDA'));
 assert.equal(app.inserts.length,0);
 assert.equal(app.sends.length,0);
});

test('confirmations are linked to employee and company for delivery tracking',async()=>{
 const app=setup({sending:true}); await app.handler(await request('SALIDA'));
 assert.equal(app.statuses[0].message_id,'wamid.reply');
 assert.equal(app.statuses[0].employee_id,'employee');
 assert.equal(app.statuses[0].organization_id,'org');
 assert.equal(app.statuses[0].action,'out');
 assert.equal(app.statuses[0].status,undefined); // Never overwrite a delivered/read event racing the send.
});
test('unknown commands send help without recording attendance, once per Meta event',async()=>{
 const app=setup({sending:true});
 const first=await app.handler(await request('SOLICITUD NO SOPORTADA'));
 assert.equal((await first.json()).messages[0].status,'help_sent');
 await app.handler(await request('SOLICITUD NO SOPORTADA'));
 assert.equal(app.inserts.length,0); assert.equal(app.sends.length,1);
 assert.equal(app.sends[0].body.text.body,commandHelp);
 assert.equal(app.statuses[0].action,'help');
});
test('missing outbound message ID never reports a confirmation as accepted',async()=>{
 const app=setup({sending:true,missingMessageId:true});
 const result=await (await app.handler(await request('ENTRADA'))).json();
 assert.equal(result.messages[0].status,'recorded_confirmation_failed');
 assert.equal(app.statuses.length,0);
});
test('tracking failure does not discard a saved movement or resend its confirmation',async()=>{
 const app=setup({sending:true,trackingError:true});
 const result=await (await app.handler(await request('ENTRADA'))).json();
 assert.equal(app.inserts.length,1); assert.equal(app.sends.length,1);
 assert.equal(result.messages[0].confirmation.sent,true);
 assert.ok(result.messages[0].confirmation.trackingError);
});

test('Meta rejection persists safe diagnostic codes without credentials or message contents',async()=>{
 const app=setup({sending:true,metaStatus:400});
 await app.handler(await request('ENTRADA'));
 const diagnostic=app.tableInserts.find((item)=>item.table==='whatsapp_reply_failures');
 assert.equal(diagnostic.row.error_code,131037);
 assert.equal(diagnostic.row.error_kind,'meta');
 assert.equal(diagnostic.row.provider_message_id,'wamid.test');
 assert.equal(diagnostic.row.employee_id,'employee');
 assert.equal(diagnostic.row.organization_id,'org');
 assert.ok(!JSON.stringify(diagnostic).includes('test-token'));
 assert.equal(diagnostic.row.error,undefined);
});
test('missing sending credentials persist a configuration diagnostic',async()=>{
 const app=setup(); await app.handler(await request('ENTRADA'));
 const diagnostic=app.tableInserts.find((item)=>item.table==='whatsapp_reply_failures');
 assert.equal(diagnostic.row.error_kind,'configuration');
 assert.equal(app.inserts.length,1);
});

for(const code of [131049,131042]){
 test(`delivery failure ${code} never removes an existing attendance movement`,async()=>{
  const app=setup({sending:true});
  await app.handler(await request('ENTRADA','wamid.saved'));
  const before=JSON.stringify([...app.storedMessages]);
  const response=await app.handler(await request(null,undefined,[{id:'wamid.reply',status:'failed',errors:[{code}]}]));
  assert.equal(response.status,200);
  assert.equal(JSON.stringify([...app.storedMessages]),before);
  assert.equal(app.storedMessages.size,1);
  assert.equal(app.sends.length,1);
  assert.equal(app.statuses.at(-1).errors[0].code,code);
 });
}
test('welcome restriction status alone does not query employees or create a check-in',async()=>{
 const app=setup({sending:true});
 const response=await app.handler(await request(null,undefined,[{id:'wamid.welcome',status:'failed',errors:[{code:131049}]}]));
 assert.equal(response.status,200);
 assert.equal(app.inserts.length,0);
 assert.equal(app.sends.length,0);
 assert.deepEqual(app.queried,['whatsapp_outbound_messages']);
});
test('realistic replay after a successful check-in stores and confirms exactly once',async()=>{
 const app=setup({sending:true});
 const first=await app.handler(await request('ENTRADA','wamid.replay'));
 const retry=await app.handler(await request('ENTRADA','wamid.replay'));
 assert.equal((await first.json()).messages[0].status,'recorded');
 assert.equal((await retry.json()).messages[0].status,'duplicate');
 assert.equal(app.storedMessages.size,1);
 assert.equal(app.sends.length,1);
});
test('simultaneous identical provider messages cannot create two saved movements',async()=>{
 const app=setup({sending:true});
 const responses=await Promise.all([app.handler(await request('ENTRADA','wamid.concurrent')),app.handler(await request('ENTRADA','wamid.concurrent'))]);
 const statuses=await Promise.all(responses.map(async(r)=>(await r.json()).messages[0].status));
 assert.ok(statuses.includes('recorded'));
 assert.ok(statuses.includes('duplicate'));
 assert.equal(app.storedMessages.size,1);
 assert.equal(app.sends.length,1);
});
test('HOLA provides instructions and never creates a test attendance record',async()=>{
 const app=setup({sending:true});
 const result=await (await app.handler(await request('HOLA','wamid.hello'))).json();
 assert.equal(result.messages[0].status,'help_sent');
 assert.equal(app.storedMessages.size,0);
 assert.equal(app.sends[0].body.text.body,commandHelp);
});
test('inactive employees are ignored without contacting Meta',async()=>{
 const app=setup({sending:true,active:false});
 const result=await (await app.handler(await request('ENTRADA'))).json();
 assert.equal(result.messages[0].reason,'employee_inactive');
 assert.equal(app.inserts.length,0);
 assert.equal(app.sends.length,0);
});
test('a genuinely unknown phone is ignored without creating an employee',async()=>{
 const app=setup({sending:true,employeeFound:false});
 const response=await app.handler(await request('ENTRADA'));
 assert.equal(response.status,200);
 assert.equal((await response.json()).messages[0].reason,'employee_not_found');
 assert.equal(app.tableInserts.length,0);
 assert.equal(app.sends.length,0);
});
test('a database outage during employee lookup requests provider retry instead of losing the message',async()=>{
 const app=setup({sending:true,employeeError:{code:'XX000',message:'Temporary lookup failure'}});
 const response=await app.handler(await request('ENTRADA'));
 assert.equal(response.status,503);
 assert.equal(app.storedMessages.size,0);
 assert.equal(app.sends.length,0);
});
test('delivery status storage failure requests provider retry',async()=>{
 const app=setup({trackingError:true});
 const response=await app.handler(await request(null,undefined,[{id:'wamid.failed',status:'failed',errors:[{code:131049}]}]));
 assert.equal(response.status,503);
 assert.equal(app.storedMessages.size,0);
});
test('a duplicate lookup outage does not insert attendance or send a confirmation',async()=>{
 const app=setup({sending:true,lookupError:{message:'Temporary lookup failure'}});
 assert.equal((await app.handler(await request('ENTRADA'))).status,503);
 assert.equal(app.inserts.length,0);
 assert.equal(app.sends.length,0);
});
test('a tampered payload with an otherwise valid signature is rejected before database access',async()=>{
 const app=setup({sending:true});
 const original=await request('ENTRADA');
 const tampered=new Request(original.url,{method:'POST',headers:original.headers,body:(await original.text()).replace('ENTRADA','SALIDA')});
 assert.equal((await app.handler(tampered)).status,401);
 assert.equal(app.queried.length,0);
});
for(const [type,field] of [['button',{button:{text:'SALIDA'}}],['interactive',{interactive:{list_reply:{title:'SALIDA'}}}]]){
 test(`${type} commands store the same movement as text commands`,async()=>{
  const app=setup({sending:true});
  const body=JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:'test-phone'},messages:[{id:'wamid.'+type,from:'525500000000',timestamp:'1792843200',type,...field}]}}]}]});
  assert.equal((await app.handler(await signedBody(body))).status,200);
  assert.equal(app.storedMessages.size,1);
  assert.equal([...app.storedMessages.values()][0].type,'out');
  assert.equal(app.sends.length,1);
 });
}
test('delivery callbacks retain the provider timestamp for atomic database ordering',async()=>{
 const app=setup();const response=await app.handler(await request(null,undefined,[{id:'wamid.delivery',status:'read',timestamp:'1794650400'}]));
 assert.equal(response.status,200);assert.equal(app.statuses[0].provider_status_at,new Date(1794650400*1000).toISOString());assert.equal(app.statuses[0].status_at,app.statuses[0].provider_status_at);
});
