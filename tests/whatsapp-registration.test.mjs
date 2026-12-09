import { isValidMexicanPhone, normalizePhoneNumber } from "../src/lib/utils.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
function setup(role='owner', result={success:true}, ok=true, platformAdmin=false, authorizationError=null) {
 const calls=[];let membershipLookups=0;
 let source=readFileSync(new URL('../supabase/functions/whatsapp-send-welcome/index.ts',import.meta.url),'utf8').replace('import { withSupabase } from "npm:@supabase/server@1";','const withSupabase = (_config, handler) => handler;').replace('export default {','globalThis.app = {');
 source = source.replace(/^import .* from "\.\.\/\.\.\/\.\.\/src\/lib\/utils\.ts";\r?\n/m, "");
 const shared = readFileSync(new URL('../supabase/functions/_shared/whatsapp-template.ts', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '').replace('const json =', 'const templateJson =').replace(/(?<!\.)\bjson\(/g, 'templateJson(');
 source = shared + '\n' + source.replace(/^import .*whatsapp-template.*;\r?\n/m, '');
 source=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const q={select(){return q;},eq(){return q;},async maybeSingle(){return {data:{role},error:null};}};
 const context=vm.createContext({isValidMexicanPhone, normalizePhoneNumber, Request,Response,AbortSignal,Deno:{env:{get(name){return {WHATSAPP_ACCESS_TOKEN:'server-token',WHATSAPP_PHONE_NUMBER_ID:'configured-number'}[name];}}},fetch:async(url,options)=>{calls.push({url,options});return Response.json(result,{status:ok?200:400});}});
 vm.runInContext(source,context);
 return {calls,get membershipLookups(){return membershipLookups;},run:async(pin='654321')=>context.app.fetch(new Request('https://test.invalid',{method:'POST',body:JSON.stringify({action:'register',pin})}),{userClaims:{id:'user'},supabase:{from:()=>{membershipLookups+=1;return q;},async rpc(name){assert.equal(name,'is_platform_admin');return {data:platformAdmin,error:authorizationError};}}})};
}
test('registration denies company owners and never contacts Meta',async()=>{const app=setup('owner');assert.equal((await app.run()).status,403);assert.equal(app.calls.length,0);assert.equal(app.membershipLookups,0);});
test('platform-admin lookup failure denies registration',async()=>{const app=setup('owner',{success:true},true,false,{message:'unavailable'});assert.equal((await app.run()).status,500);assert.equal(app.calls.length,0);});
test('invalid registration PIN never reaches Meta',async()=>{const app=setup('owner',{success:true},true,true);assert.equal((await app.run('123')).status,400);assert.equal(app.calls.length,0);});
test('platform admin registers the shared sender without company membership',async()=>{const app=setup('owner',{success:true},true,true);const response=await app.run();const body=await response.text();assert.equal(JSON.parse(body).registered,true);assert.equal(app.membershipLookups,0);assert.match(app.calls[0].url,/configured-number\/register$/);assert.deepEqual(JSON.parse(app.calls[0].options.body),{messaging_product:'whatsapp',pin:'654321'});assert.ok(!body.includes('654321'));assert.ok(!body.includes('server-token'));});
test('Meta rejection never appears as successful registration or echoes sensitive message',async()=>{const app=setup('owner',{error:{code:190,message:'secret diagnostic 654321'}},false,true);const body=await (await app.run()).text();assert.equal(JSON.parse(body).registered,false);assert.equal(JSON.parse(body).code,190);assert.ok(!body.includes('654321'));});
