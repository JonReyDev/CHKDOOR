import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createHmac } from 'node:crypto';
import { WebhookSignatureValidator } from 'mercadopago';

const contract = { id:'00000000-0000-4000-8000-000000000001',organization_id:'org',provider_id:'mp1',plan_id:'empresa',seats:2,monthly_amount:249,status:'pending',checkout_url:'https://www.mercadopago.com.mx/subscriptions/checkout?preapproval_id=mp1' };
const remote = { id:'mp1',external_reference:contract.id,status:'authorized',last_modified:'2026-11-05T10:00:00Z',auto_recurring:{frequency:1,frequency_type:'months',transaction_amount:249,currency_id:'MXN'} };
function setup({ role='owner', paymentStatus='approved', amount=249, refundedAmount=0, approvalDate='2026-11-05T10:00:00Z', invoicePreapprovalId='mp1', invoiceDebitDate='2026-11-05T10:00:00Z', saveFails=false, env={}, reservationCreated=false }={}) {
 const calls=[]; const ledger=[];
 const db={
  from(table) {
   const q={select(){return q;},eq(){return q;},or(){return q;},order(){return q;},limit(){return q;},update(row){calls.push({update:table,row});return q;},async maybeSingle(){calls.push({read:table});return {data:table==='organization_members'?{role}:contract,error:null};},then(resolve){return Promise.resolve({data:[contract],error:null}).then(resolve);}};
   return q;
  },
  async rpc(name,input){calls.push({rpc:name,input});if(name==='reserve_billing_checkout')return {data:{created:reservationCreated,subscription:contract},error:null};ledger.push(input);return {error:saveFails?{message:'offline'}:null};},
 };
 let shared=readFileSync(new URL('../supabase/functions/_shared/billing.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
 const context=vm.createContext({Request,Response,URL,AbortSignal,Date,console:{error(){}},WebhookSignatureValidator,
  withSupabase(_config,handler){return handler;},
  Deno:{env:{get(name){return {MERCADOPAGO_ACCESS_TOKEN:'test-token',MERCADOPAGO_WEBHOOK_SECRET:'test-secret',MERCADOPAGO_CREDENTIALS_MODE:'production',BILLING_APP_URL:'https://example.test',MERCADOPAGO_CHECKOUT_ENABLED:'true',...env}[name];}}},
  fetch:async(url,options)=>{
   calls.push({url,body:options.body?JSON.parse(options.body):null});
   if(url.includes('/v1/payments/'))return Response.json({id:7,status:paymentStatus,transaction_amount:amount,transaction_amount_refunded:refundedAmount,currency_id:'MXN',date_approved:approvalDate,date_last_updated:'2026-11-05T11:00:00Z'});
   if(url.includes('/authorized_payments/'))return Response.json({id:9,preapproval_id:invoicePreapprovalId,debit_date:invoiceDebitDate,payment:{id:7,status:paymentStatus}});
   return Response.json({...remote,init_point:contract.checkout_url});
  },
 });
 const transpile=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 vm.runInContext(transpile(shared+'\nglobalThis.shared={nextMonth,validateSubscription,checkoutURL};'),context);
 for(const [file,name] of [['billing-webhook','webhook'],['billing-checkout','checkout']]){
  const source=readFileSync(new URL(`../supabase/functions/${file}/index.ts`,import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export default {',`globalThis.${name} = {`);
  vm.runInContext(transpile(source),context);
 }
 return {calls,ledger,shared:context.shared,
  webhook:request=>context.webhook.fetch(request,{supabaseAdmin:db}),
  checkout:input=>context.checkout.fetch(new Request('https://example.test',{method:'POST',body:JSON.stringify({organizationId:'org',action:'checkout',plan:'empresa',seats:2,payerEmail:'owner@example.test',...input})}),{supabase:db,supabaseAdmin:db,userClaims:{id:'owner',email:'owner@example.test'}}),
 };
}
function signed({type='subscription_authorized_payment',id='9',bodyId=id,bad=false}={}){
 const ts='1793872800',requestId='test-request';
 const hmac=createHmac('sha256','test-secret').update(`id:${id.toLowerCase()};request-id:${requestId};ts:${ts};`).digest('hex');
 return new Request(`https://example.test?data.id=${id}`,{method:'POST',headers:{'x-request-id':requestId,'x-signature':`ts=${ts},v1=${bad?'0'.repeat(64):hmac}`},body:JSON.stringify({type,data:{id:bodyId}})});
}
test('invalid payment signature cannot read data or contact Mercado Pago',async()=>{const app=setup();assert.equal((await app.webhook(signed({bad:true}))).status,401);assert.equal(app.calls.length,0);});
test('body ID cannot replace the signed query ID',async()=>{const app=setup();assert.equal((await app.webhook(signed({bodyId:'10'}))).status,400);assert.equal(app.calls.length,0);});
test('verified recurring payment is stored using provider data and bounded calendar month',async()=>{const app=setup();assert.equal((await app.webhook(signed())).status,200);assert.equal(app.ledger[0].payment_status,'approved');assert.equal(app.ledger[0].ends_at,'2026-12-05T10:00:00.000Z');});
test('unapproved recurring payments are ignored',async()=>{for(const paymentStatus of ['pending','in_process','rejected']){const app=setup({paymentStatus});assert.equal((await app.webhook(signed())).status,200);assert.equal(app.ledger.length,0);}});
test('invoice must refer to the exact linked subscription',async()=>{const app=setup({invoicePreapprovalId:'other'});assert.equal((await app.webhook(signed())).status,503);assert.equal(app.ledger.length,0);});
test('billing period uses the provider payment approval date, not invoice debit date',async()=>{const app=setup({approvalDate:'2026-11-05T10:00:00Z',invoiceDebitDate:'2030-01-31T10:00:00Z'});assert.equal((await app.webhook(signed())).status,200);assert.equal(app.ledger[0].starts_at,'2026-11-05T10:00:00.000Z');assert.equal(app.ledger[0].ends_at,'2026-12-05T10:00:00.000Z');});
test('partial refunds are recorded as refunded to revoke access',async()=>{const app=setup({refundedAmount:1});assert.equal((await app.webhook(signed())).status,200);assert.equal(app.ledger[0].payment_status,'refunded');});
test('wrong amount never grants an entitlement',async()=>{const app=setup({amount:1});assert.equal((await app.webhook(signed())).status,503);assert.equal(app.ledger.length,0);});
test('chargebacks overwrite the payment state for database revocation',async()=>{const app=setup({paymentStatus:'charged_back'});assert.equal((await app.webhook(signed())).status,200);assert.equal(app.ledger[0].payment_status,'charged_back');});
test('storage outage requests a provider retry',async()=>{const app=setup({saveFails:true});assert.equal((await app.webhook(signed())).status,503);});
test('monthly access clamps month ends and handles leap years',()=>{const app=setup();assert.equal(app.shared.nextMonth('2027-01-31T10:00:00Z'),'2027-02-28T10:00:00.000Z');assert.equal(app.shared.nextMonth('2028-01-31T10:00:00Z'),'2028-02-29T10:00:00.000Z');});
test('checkout uses the server-calculated contract and returns Mercado Pago authorization URL',async()=>{
 const app=setup({reservationCreated:true});
 const response=await app.checkout();
 assert.equal(response.status,200);
 assert.equal((await response.json()).url,contract.checkout_url);
 const creation=app.calls.find(call=>call.url==='https://api.mercadopago.com/preapproval');
 assert.equal(creation.body.external_reference,contract.id);
 assert.equal(creation.body.payer_email,'owner@example.test');
 assert.equal(creation.body.auto_recurring.transaction_amount,contract.monthly_amount);
 assert.equal(creation.body.auto_recurring.currency_id,'MXN');
});
test('retries reuse the reserved checkout instead of creating a second provider subscription',async()=>{
 const app=setup();
 const response=await app.checkout();
 assert.equal(response.status,200);
 assert.equal((await response.json()).url,contract.checkout_url);
 assert.equal(app.calls.some(call=>call.url==='https://api.mercadopago.com/preapproval'),false);
});
test('disabled checkout feature flag prevents reservation and provider calls',async()=>{
 const app=setup({env:{MERCADOPAGO_CHECKOUT_ENABLED:'false'},reservationCreated:true});
 const response=await app.checkout();
 assert.equal(response.status,503);
 assert.equal(app.calls.some(call=>call.rpc==='reserve_billing_checkout'),false);
 assert.equal(app.calls.some(call=>call.url?.startsWith('https://api.mercadopago.com')),false);
});
test('production credentials are required before reserving a checkout',async()=>{
 const app=setup({env:{MERCADOPAGO_CREDENTIALS_MODE:'test'},reservationCreated:true});
 const response=await app.checkout();
 assert.equal(response.status,503);
 assert.equal(app.calls.some(call=>call.rpc==='reserve_billing_checkout'),false);
 assert.equal(app.calls.some(call=>call.url==='https://api.mercadopago.com/preapproval'),false);
});
test('payer email must be supplied before reserving a checkout',async()=>{
 const app=setup({reservationCreated:true});
 const response=await app.checkout({payerEmail:''});
 assert.equal(response.status,400);
 assert.equal(app.calls.some(call=>call.rpc==='reserve_billing_checkout'),false);
});
test('disabled checkout feature flag prevents manual reconciliation',async()=>{
 const app=setup({env:{MERCADOPAGO_CHECKOUT_ENABLED:'false'}});
 const response=await app.checkout({action:'refresh'});
 assert.equal(response.status,503);
 assert.equal(app.calls.some(call=>call.url?.startsWith('https://api.mercadopago.com')),false);
});
test('only organization owners can create Mercado Pago subscriptions',async()=>{
 const app=setup({role:'admin',reservationCreated:true});
 const response=await app.checkout();
 assert.equal(response.status,403);
 assert.equal(app.calls.some(call=>call.url?.startsWith('https://api.mercadopago.com')),false);
});
