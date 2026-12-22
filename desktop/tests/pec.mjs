import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';

// The words come from the interface's language, which needs React: here they are always the English ones.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './i18n') return { url: 'data:text/javascript,export const tr = (it, en) => en;', shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { PEC_PROVIDERS, isReceipt, pecLabel, providerOf } = await import('../src/lib/pec.ts');

const sent = (...states) => ({ kind: 'sent', recipients: states.map((state, at) => ({ address: `${at}@pec.example`, state, at })) });

test('a sent message shows the worst news, and an ordinary mailbox is not one to wait for', () => {
  const text = (...states) => pecLabel(sent(...states)).text;
  assert.equal(text('submitted'), 'No receipt');
  assert.equal(text('accepted', 'accepted'), 'Accepted');
  assert.equal(text('delivered', 'accepted'), 'Delivered to 1 of 2');
  assert.equal(text('delivered', 'ordinary'), 'Delivered');
  assert.equal(text('ordinary'), 'Accepted');
  assert.equal(text('delivered', 'late'), 'Late');
  assert.equal(text('delivered', 'late', 'undelivered'), 'Not delivered to 1 of 3');
  assert.equal(text('refused', 'refused'), 'Refused');
  assert.equal(pecLabel(sent('delivered', 'accepted')).tone, 'info', 'green only when everyone has it');
});

test('only receipts cannot be answered', () => {
  assert.deepEqual(['certified', 'anomaly', 'sent', 'plain'].map((kind) => isReceipt({ kind })), [false, false, false, false]);
  assert.ok(isReceipt({ kind: 'accepted' }) && isReceipt({ kind: 'late' }));
  assert.equal(isReceipt(undefined), false);
  assert.equal(pecLabel({ kind: 'plain' }), null);
});

test('a connected mailbox is recognized by its server', () => {
  for (const { id, servers } of PEC_PROVIDERS) assert.equal(providerOf({ imap_host: servers.imapHost }), id);
  assert.equal(providerOf({ imap_host: 'imap.studio.example' }), 'other');
});
