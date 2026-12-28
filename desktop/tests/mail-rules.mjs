// The rules made from a message (src/lib/mail-rules.ts): what the editor proposes and sends, and the words of the settings.
// What a rule does is tested in app/tests/message_rules.rs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { entryIcon, entryTitle } from '../src/lib/activity-log.ts';
import { backendTextItalian } from '../src/lib/backend-text.ts';
import { parseAppEvent } from '../src/lib/events.ts';
import { actionText, conditionsText, draftOf, ruleFrom, ruleOf, tallyText, undoText } from '../src/lib/mail-rules.ts';

const italian = (it) => it;
const english = (_it, en) => en;
const message = { account_id: 2, from_addr: 'ordini@fornitore.test' };

test('PU13 the editor proposes the mailbox and the sender, and no action', () => {
  const draft = ruleFrom(message);
  assert.equal(draft.account_id, 2);
  assert.equal(draft.fields.from, 'ordini@fornitore.test');
  assert.equal(draft.action, null);
  assert.equal(ruleOf(draft), null, 'nothing can be saved or previewed before the person chooses what to do');
});

test('PU13 only the fields with something in them are conditions', () => {
  const draft = { ...ruleFrom(message), action: { kind: 'label', label: 'Preventivi' } };
  const conditions = (fields) => ruleOf({ ...draft, fields: { ...draft.fields, ...fields } }).conditions;
  assert.deepEqual(conditions({}), [{ kind: 'from', value: 'ordini@fornitore.test' }]);
  assert.deepEqual(conditions({ from: ' ', subject: ' preventivo ', files: 'some' }), [{ kind: 'subject', value: 'preventivo' }, { kind: 'attachment' }]);
  assert.deepEqual(conditions({ from: '', files: 'named' }), [{ kind: 'attachment_name', value: '' }], 'the backend asks to complete it');
});

test('PU13 a kept rule opens as it was written', () => {
  const kept = {
    id: 7, revision: 3, account_id: 2, all: false, enabled: false, action: { kind: 'archive' },
    conditions: [{ kind: 'from', value: 'a@b.test' }, { kind: 'to', value: 'me@b.test' }, { kind: 'subject', value: 'preventivo' }, { kind: 'attachment_name', value: 'pdf' }],
  };
  assert.deepEqual(ruleOf(draftOf({ ...kept, problem: null, arrivals: {}, run: null })), kept, 'and nothing of the settings goes back');
  assert.deepEqual(ruleOf(draftOf({ ...kept, conditions: [{ kind: 'attachment' }] })).conditions, [{ kind: 'attachment' }]);
});

test('PU15 the settings say what a rule asks for, what it does and how it went', () => {
  const conditions = [{ kind: 'from', value: 'a@b.test' }, { kind: 'subject', value: 'preventivo' }];
  assert.equal(conditionsText({ conditions, all: true }, italian), 'Da a@b.test e oggetto con «preventivo»');
  assert.equal(conditionsText({ conditions, all: false }, english), 'From a@b.test or subject with “preventivo”');
  assert.equal(actionText({ kind: 'label', label: 'Preventivi' }, italian), 'Applica l’etichetta «Preventivi»');
  const tally = { run: 0, total: 4, done: 2, former: 0, already: 0, pending: 1, failed: 1, cancelled: 0, undone: 0, error: null };
  assert.equal(tallyText(tally, italian), 'riusciti 2, da fare 1, non riusciti 1');
  assert.equal(undoText(tally, italian), 'Riguarda 2 messaggi, quelli ancora come li ha lasciati la regola.');
  assert.equal(undoText({ done: 1, former: 0 }, italian), 'Riguarda 1 messaggio, se è ancora come lo ha lasciato la regola.');
  assert.match(undoText({ ...tally, former: 1 }, italian), /la regola\. Cambiati con l’azione che la regola aveva prima: 1\.$/, 'the person changed the rule since');
  assert.deepEqual(parseAppEvent({ kind: 'rules-changed' }), { kind: 'rules-changed' });
  const entry = { kind: 'action', code: 'ruleArchive', outcome: 'done' };
  assert.equal(entryTitle(entry, { tr: italian, backendText: String }), 'Archiviato da una regola');
  assert.equal(entryIcon(entry), 'archive');
  assert.match(backendTextItalian('The messages or the rules changed after this preview. Look at the new one and confirm again.'), /conferma di nuovo/);
});
