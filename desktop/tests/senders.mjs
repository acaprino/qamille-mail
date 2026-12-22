import assert from 'node:assert/strict';
import test from 'node:test';
import { copiedDraft, isBlankDraft, senderChoices, senderKey } from '../src/lib/composer.ts';
import { ownAddresses, replyAllRecipients } from '../src/lib/reply-all.ts';

const alias = { email: 'team@studio.test', name: 'Team', signature_id: 3, signature_after_quote: true };
const accounts = [
  { id: 1, name: 'Studio', email: 'me@studio.test', signature: { Id: 2 }, aliases: [alias] },
  { id: 2, name: 'Home', email: 'me@home.test', signature: 'None', aliases: [{ ...alias, signature_id: null }] },
];
const signatures = [{ id: 2, modified: 8 }, { id: 3, modified: 9 }];

test('switching sender applies only the defaults of the selected address on that mailbox', () => {
  const choices = senderChoices(accounts, signatures);
  assert.equal(choices.length, 4);
  assert.equal(new Set(choices.map((c) => c.value)).size, 4);
  const team = choices.find((c) => c.value === senderKey(1, 'TEAM@studio.test'));
  assert.equal(team.via, 'me@studio.test');
  assert.equal(choices[3].via, 'me@home.test');
  assert.deepEqual(team.defaults, {
    account_id: 1, from_alias: alias.email, signature_id: 3, signature_after_quote: true,
  });
  assert.deepEqual(choices[0].defaults, {
    account_id: 1, from_alias: null, signature_id: 2, signature_after_quote: false,
  });
  assert.equal(choices[2].defaults.signature_id, null);
  assert.equal(choices[3].defaults.signature_id, null);
  assert.equal(senderChoices(accounts, [], 1).length, 2);
  assert.equal(senderChoices(accounts, [], 1)[0].defaults.signature_id, null);
});

test('automatic primary selection uses the last available signature, then the newest', () => {
  const primary = { ...accounts[0], signature: 'MostRecent', last_signature: 2 };
  assert.equal(senderChoices([primary], signatures)[0].defaults.signature_id, 2);
  assert.equal(senderChoices([primary], signatures.slice(1))[0].defaults.signature_id, 3);
  assert.equal(senderChoices([primary], [])[0].defaults.signature_id, null);
  // The last message was sent with no signature: the next one starts without it too.
  assert.equal(senderChoices([{ ...primary, last_signature: 0 }], signatures)[0].defaults.signature_id, null);
});

test('reply all excludes every alias and a recovered copy keeps the manual position', () => {
  const target = replyAllRecipients({ to: ['Team <TEAM@studio.test>'], cc: ['me@home.test', 'cc@home.test'] },
    'client@domain.test', ownAddresses(accounts));
  assert.deepEqual(target, { to: 'client@domain.test', cc: 'cc@home.test' });
  const original = { ...senderChoices(accounts, signatures)[1].defaults, signature_after_quote: false, attachments: [] };
  const copy = copiedDraft(original, { id: 8, signature_after_quote: true, from_alias: null });
  assert.equal(copy.from_alias, alias.email);
  assert.equal(copy.signature_after_quote, false);
  assert.equal(copy.signature_id, 3);
});

test('a new message with only its signature is blank, one with any content is not', () => {
  const blank = { to: '', cc: '', subject: '', body: '', quote: '', attachments: [], signature_id: 3 };
  assert.equal(isBlankDraft(blank), true);
  for (const content of [{ to: 'a@example.invalid' }, { bcc: 'a@example.invalid' }, { subject: 'x' }, { body: '<p>x</p>' },
    { quote: 'On Monday' }, { attachments: ['a.eml'] }]) assert.equal(isBlankDraft({ ...blank, ...content }), false);
});
