import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {parseAttendanceCommand} from '../supabase/functions/_shared/attendance-command.ts';
import {webcrypto} from 'node:crypto';
const secret='test-signature-secret';
function setup({duplicate=false,insertError=null}={}){
 let inserts=[];let statuses=[];let queried=[];
 const client={from(table){queried.push(table);const q={select(){return q;},in(){return q;},eq(){return q;},insert(row){inserts.push(row);return q;},upsert(row){if(table==='whatsapp_outbound_messages')statuses.push(row);return q;},async maybeSingle(){return {data:table==='employees'?{id:'employee',name:'Test',organization_id:'org',active:true}:table==='organizations'?{time_zone:'America/Mexico_City'}:duplicate?{id:'existing'}:null,error:null};},async single(){return {data:insertError?null:{id:'event'},error:insertError};}};return q;}};
 let source=readFileSync(new URL('../supabase/functions/whatsapp-webhook/index.ts',import.meta.url),'utf8').replace('import { withSupabase } from "npm:@supabase/server@1";','const withSupabase = (_config, handler) => handler;').replace('import { parseAttendanceCommand } from "../_shared/attendance-command.ts";','').replace('export default {','globalThis.webhook = {');
 source=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const context=vm.createContext({parseAttendanceCommand,crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Request,Response,URL,console:{error(){},info(){}},Deno:{env:{get(name){return name==='META_APP_SECRET'?secret:undefined;}}}});
 vm.runInContext(source,context);
 return {handler:(request)=>context.webhook.fetch(request,{supabaseAdmin:client}),inserts,statuses,queried};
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
