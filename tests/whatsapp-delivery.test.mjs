import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryErrorCode, explainDeliveryFailure, immediateDeliveryRetryAllowed } from '../src/lib/whatsapp-delivery.ts';

test('131049 explains the Meta restriction without encouraging immediate retries', () => {
  const errors=[{code:131049,message:'This message was not delivered to maintain healthy ecosystem engagement.',title:'This message was not delivered to maintain healthy ecosystem engagement.'}];
  assert.equal(deliveryErrorCode(errors),131049);
  assert.match(explainDeliveryFailure(errors),/Meta limitó/);
  assert.match(explainDeliveryFailure(errors),/No reintentes inmediatamente/);
  assert.equal(immediateDeliveryRetryAllowed(errors),false);
  assert.doesNotMatch(explainDeliveryFailure(errors),/This message/);
});
test('131042 identifies WhatsApp Business billing as a separate problem', () => {
  const errors=[{code:131042}];
  assert.match(explainDeliveryFailure(errors),/método de pago/);
  assert.equal(immediateDeliveryRetryAllowed(errors),false);
});
test('unknown delivery errors preserve diagnostics without repeating identical messages', () => {
  const text=explainDeliveryFailure([{code:131026,message:'Message undeliverable',title:'Message undeliverable'}]);
  assert.equal(text.match(/Message undeliverable/g).length,1);
  assert.match(text,/131026/);
  assert.equal(immediateDeliveryRetryAllowed([{code:131026}]),true);
});
test('missing and malformed diagnostics have a safe fallback', () => {
  for(const value of [null,undefined,{},[null,'bad'],[]]){
    assert.equal(deliveryErrorCode(value),undefined);
    assert.match(explainDeliveryFailure(value),/Revisa el estado/);
  }
});
