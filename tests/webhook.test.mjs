import { checkConfirmation, commandHelp } from "../supabase/functions/_shared/whatsapp-responses.ts";
import { isValidMexicanPhone, normalizePhoneNumber } from "../src/lib/utils.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {parseAttendanceCommand} from '../supabase/functions/_shared/attendance-command.ts';
import {webcrypto} from 'node:crypto';
const secret='test-signature-secret';
function setup({duplicate=false,insertError=null,sending=false,metaStatus=200,trackingError=false,missingMessageId=false}={}){
 let inserts=[];let statuses=[];let queried=[];let sends=[];let helpClaims=new Set();let tableInserts=[];
 const client={from(table){queried.push(table);const q={select(){return q;},in(){return q;},eq(){return q;},insert(row){tableInserts.push({table,row});if(table==='clock_entries')inserts.push(row);if(table==='whatsapp_help_receipts'){q.claim=row.provider_message_id;}return q;},upsert(row){if(table==='whatsapp_outbound_messages')statuses.push(row);return table==='whatsapp_outbound_messages'?Promise.resolve({error:trackingError?{message:'storage unavailable'}:null}):q;},async maybeSingle(){return {data:table==='employees'?{id:'employee',name:'Test',organization_id:'org',active:true}:table==='organizations'?{time_zone:'America/Mexico_City'}:duplicate?{id:'existing'}:null,error:null};},async single(){if(table==='whatsapp_help_receipts'){if(helpClaims.has(q.claim))return {data:null,error:{code:'23505'}};helpClaims.add(q.claim);return {data:{provider_message_id:q.claim},error:null};}return {data:insertError?null:{id:'event'},error:insertError};}};return q;}};
 let source=readFileSync(new URL('../supabase/functions/whatsapp-webhook/index.ts',import.meta.url),'utf8').replace('import { withSupabase } from "npm:@supabase/server@1";','const withSupabase = (_config, handler) => handler;').replace('import { parseAttendanceCommand } from "../_shared/attendance-command.ts";','').replace('export default {','globalThis.webhook = {');
 source = source.replace(/^import .* from "\.\.\/\.\.\/\.\.\/src\/lib\/utils\.ts";\r?\n/m, "");
 source=source.replace('import { checkConfirmation, commandHelp } from "../_shared/whatsapp-responses.ts";','');
 source=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const context=vm.createContext({checkConfirmation,commandHelp,AbortSignal,isValidMexicanPhone, normalizePhoneNumber, parseAttendanceCommand,crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Request,Response,URL,console:{error(){},info(){}},fetch:async(url,options)=>{sends.push({url,body:JSON.parse(options.body)});return Response.json(metaStatus===200?(missingMessageId?{}:{messages:[{id:'wamid.reply'}]}):{error:{code:131037,message:'Display name approval required'}},{status:metaStatus});},Deno:{env:{get(name){return name==='META_APP_SECRET'?secret:sending?{WHATSAPP_ACCESS_TOKEN:'test-token',WHATSAPP_PHONE_NUMBER_ID:'test-phone'}[name]:undefined;}}}});
 vm.runInContext(source,context);
 return {handler:(request)=>context.webhook.fetch(request,{supabaseAdmin:client}),inserts,statuses,queried,sends,tableInserts};
}
async function request(command='PAUSA LIBRE',id='wamid.test',statuses=[]){
 const body=JSON.stringify({entry:[{changes:[{value:{messages:command===null?[]:[{id,from:'525500000000',timestamp:'1792843200',text:{body:command}}],statuses}}]}]});
 const key=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Buffer.from(await webcrypto.subtle.sign('HMAC',key,new TextEncoder().encode(body))).toString('hex');
 return new Request('https://example.test/webhook',{method:'POST',body,headers:{'x-hub-signature-256':`sha256=${signature}`}});
}
test('invalid signature never reaches employee data',async()=>{const app=setup();const r=await app.handler(new Request('https://example.test/webhook',{method:'POST',body:'{}'}));assert.equal(r.status,401);assert.equal(app.queried.length,0);});
test('signed unpaid pause stores exact provider identity and explicit treatment',async()=>{const app=setup();const r=await app.handler(await request());assert.equal(r.status,200);assert.equal(app.inserts[0].type,'break_start');assert.equal(app.inserts[0].break_paid,false);assert.equal(app.inserts[0].provider_message_id,'wamid.test');});
test('default pause counts as work and resume is a distinct event',async()=>{const app=setup();await app.handler(await request('PAUSA'));assert.equal(app.inserts[0].break_paid,true);await app.handler(await request('REANUDAR','wamid.resume'));assert.equal(app.inserts[1].type,'break_end');});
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
