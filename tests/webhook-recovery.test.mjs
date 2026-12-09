import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto, createHmac } from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';
import { parseAttendanceCommand } from '../supabase/functions/_shared/attendance-command.ts';
import { checkConfirmation, commandHelp } from '../supabase/functions/_shared/whatsapp-responses.ts';
import { isValidMexicanPhone, normalizePhoneNumber } from '../src/lib/utils.ts';
function setup({lookupFails=false,statusFails=false,unpaid=false}={}) {
 const claims=new Set(); const sends=[];
 const db={from(table){
  const q={select(){return q;},in(){return q;},eq(){return q;},insert(row){q.row=row;return q;},
   async upsert(){return {error:statusFails?{message:'offline'}:null};},
   async maybeSingle(){return table==='employees'?{data:lookupFails?null:{id:'e',name:'QA',phone:'525500000001',organization_id:'o',active:true,whatsapp_opt_in_at:'2026-12-01T12:00:00Z'},error:lookupFails?{message:'offline'}:null}:{data:null,error:null};},
   async single(){
    if(table==='clock_entries')return {data:null,error:unpaid?{code:'PBC01'}:{code:'XX000'}};
    if(table==='whatsapp_help_receipts'){if(claims.has(q.row.provider_message_id))return {error:{code:'23505'}};claims.add(q.row.provider_message_id);}
    return {data:{id:'ok'},error:null};
   },
  };return q;
 }};
 const source=readFileSync(new URL('../supabase/functions/whatsapp-webhook/index.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export default {','globalThis.app = {');
 const context=vm.createContext({Request,Response,URL,TextEncoder,TextDecoder,Uint8Array,AbortSignal,crypto:webcrypto,parseAttendanceCommand,checkConfirmation,commandHelp,isValidMexicanPhone,normalizePhoneNumber,
  console:{error(){},info(){}},withSupabase(_config,handler){return handler;},
  Deno:{env:{get(name){return {META_APP_SECRET:'test-secret',WHATSAPP_ACCESS_TOKEN:'test-token',WHATSAPP_PHONE_NUMBER_ID:'test-sender'}[name];}}},
  fetch:async(_url,options)=>{sends.push(JSON.parse(options.body));return Response.json({messages:[{id:'outbound'}]});},
 });
 vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText,context);
 return {sends,run:async(statusOnly=false)=>{
  const body=JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:'test-sender'},...(statusOnly?{statuses:[{id:'outbound',status:'delivered'}]}:{messages:[{id:'event-1',from:'525500000001',timestamp:'1793872800',text:{body:'ENTRADA'}}]})}}]}]});
  const signature=createHmac('sha256','test-secret').update(body).digest('hex');
  return context.app.fetch(new Request('https://example.test',{method:'POST',headers:{'x-hub-signature-256':`sha256=${signature}`},body}),{supabaseAdmin:db});
 }};
}
test('temporary employee lookup failure requests Meta retry',async()=>{const app=setup({lookupFails:true});assert.equal((await app.run()).status,503);assert.equal(app.sends.length,0);});
test('failed delivery-status storage requests Meta retry',async()=>{const app=setup({statusFails:true});assert.equal((await app.run(true)).status,503);});
test('unpaid starts return a renewal notice once, without provider retries',async()=>{const app=setup({unpaid:true});const first=await app.run();assert.equal(first.status,200);assert.equal((await first.json()).messages[0].reason,'subscription_required');assert.equal((await app.run()).status,200);assert.equal(app.sends.length,1);assert.match(app.sends[0].text.body,/renovar su suscripción/);});
