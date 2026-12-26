// Names for the people on a message (spec 2026-11-07 §4.4): the name already known for an
// address, the reader first, and a short list with the rest counted.
import assert from 'node:assert/strict';
import test from 'node:test';
import { addressOf, displayName, draftRecipients, hasRecipients, recipientEntry, splitRecipients, mailboxAddress, personIndex, recipientView, uniqueRecipients } from '../src/lib/people.ts';
import { previewContacts } from '../src/lib/preview-contacts.ts';

test('autosave and chips keep the same first recipient, including a quoted name', () => {
  const first = '"Doe, Jane" <Jane@example.invalid>';
  assert.deepEqual(uniqueRecipients([first, ...splitRecipients('JANE@example.invalid; other@example.invalid')]),
    [first, 'other@example.invalid']);
});
import { contactPatch, vcfText } from '../src/lib/contact-edit.ts';
import { emptyContact } from '../src/lib/types.ts';

test('a contact edit preserves independent updates and rejects conflicting fields or changed sources', () => {
  const command = (name, args) => previewContacts(name, args, [{ id: 1, email: 'alex@example.test' }], []).value;
  const initial = { ...emptyContact(), name: 'Initial', org: 'Before', emails: [{ label: 'work', value: 'edit@example.test' }] };
  const card = command('contacts_create', { book: 'local', fields: initial });
  const edit = (patch) => command('contacts_update', {
    id: card.id, base: card.fields, fields: { ...card.fields, ...patch }, originKeys: [card.id],
  });
  edit({ org: 'Changed elsewhere' });
  assert.deepEqual(edit({ name: 'Changed here' }).fields, { ...initial, name: 'Changed here', org: 'Changed elsewhere' });
  assert.throws(() => edit({ name: 'Stale', title: 'Must not apply' }), { code: 'contact_changed' });
  assert.equal(command('contacts_prefill', { id: card.id }).title, '');
  command('contacts_create', { book: 'google:1', fields: initial });
  assert.throws(() => edit({ title: 'Unexpected target' }), { code: 'contact_changed' });
  assert.equal(command('contacts_prefill', { id: card.id }).title, '');
  assert.deepEqual(contactPatch(initial, { ...initial, name: 'New', hidden: 'ignored' }), { name: 'New' });
});

test('editing one address on a unified contact does not copy another book’s private addresses', () => {
  const command = (name, args) => previewContacts(name, args, [{ id: 1, email: 'alex@example.test' }], []).value;
  const common = { label: 'work', value: 'shared-origin@example.test' };
  const local = { label: 'private', value: 'only-local@example.test' };
  command('contacts_create', { book: 'local', fields: { ...emptyContact(), emails: [common, local] } });
  const card = command('contacts_create', { book: 'google:1', fields: { ...emptyContact(), emails: [common] } });
  const revised = { ...common, label: 'home' };
  command('contacts_update', {
    id: card.id, base: card.fields, fields: { ...card.fields, emails: [revised, local] },
    originKeys: card.origins.map((origin) => origin.key).reverse(),
  });
  const group = command('contacts_duplicates', {}).find((item) => item.members.some((m) => m.key === card.id));
  assert.deepEqual(group.members.find((m) => m.book === 'google:1').fields.emails, [revised]);
});

test('contact search ignores accents, a hidden contact stays hidden and a file without contacts is refused', () => {
  const mail = { account_id: 1, from_name: 'Niccolò', from_addr: 'n.p@example.invalid', to: [], cc: [] };
  const command = (name, args, emails = []) => previewContacts(name, args, [{ id: 1, email: 'alex@example.invalid' }], emails).value;
  const card = command('contacts_create', { book: 'local', fields: { ...emptyContact(), name: 'Niccolò Però', emails: [{ label: '', value: 'n.p@example.invalid' }] } });
  const found = (emails) => command('contacts_list', { query: { text: 'niccolo pero' } }, emails).total;
  assert.equal(found(), 1);
  assert.equal(command('contacts_suggest', { text: 'pero' })[0].address, 'n.p@example.invalid');
  command('contacts_hide', { id: card.id, hidden: true });
  assert.equal(found([mail]), 0);
  command('contacts_hide', { id: card.id, hidden: false }, [mail]);
  assert.equal(found([mail]), 1);
  assert.throws(() => command('contacts_import_vcf', { text: 'not a vcard' }), { message: 'This file has no contacts' });
});

test('a .vcf received by mail is read in the alphabet it was sent in', () => {
  const card = 'BEGIN:VCARD\r\nFN:Niccolò\r\nEND:VCARD\r\n';
  assert.equal(vcfText(Buffer.from(card)), card);
  assert.equal(vcfText(Buffer.from(card, 'latin1')), card);
  // One letter cut in half is lost alone, not every accent of the address book.
  const cut = Buffer.from('ò').subarray(0, 1);
  assert.equal(vcfText(Buffer.concat([Buffer.from(card), cut])), `${card}\uFFFD`);
  // The mark at the start says UTF-8, whatever is broken after it.
  const marked = '\uFEFFBEGIN:VCARD\r\nFN:Anna\r\nEND:VCARD\r\n';
  assert.equal(vcfText(Buffer.concat([Buffer.from(marked), cut, cut])), `${marked}\uFFFD\uFFFD`);
});

test('a contact containing a comma, semicolon or quoted name stays one address', () => {
  for (const name of ['Rossi, Mario', 'Rossi; Mario', 'Rossi, "Mario"', 'Rossi [Team]', 'Rossi: Mario', 'Rossi @ Studio']) {
    const first = recipientEntry({ email: 'm@example.test', name });
    assert.deepEqual(splitRecipients(first + ', a@example.test'), [first, 'a@example.test']);
    assert.equal(first[0], '"');
  }
});

test('one recipient in any field permits sending', () => {
  const empty = { to: '', cc: '', bcc: '' };
  assert.equal(hasRecipients(empty), false);
  for (const field of Object.keys(empty)) {
    assert.equal(hasRecipients({ ...empty, [field]: 'a@example.test' }), true);
  }
});

const index = personIndex([
  { name: 'Ada Lovelace', address: 'Ada@Example.test' },
  { name: 'Grace Hopper', address: 'grace@example.test' },
  { name: '', address: 'nameless@example.test' },
]);

test('draft avatars combine To and Cc, omit Bcc and count a mailbox only once', () => {
  const draft = { to: '"Rossi, Rita" <rita@example.test>; ada@example.test',
    cc: 'Ada <ADA@example.test>, grace@example.test', bcc: 'private@example.test' };
  assert.deepEqual(draftRecipients(index, draft), [
    { name: 'Rossi, Rita' }, { name: 'Ada Lovelace' }, { name: 'Grace Hopper' },
  ]);
  assert.deepEqual(draftRecipients(index, { ...draft, to: '', cc: '' }), []);
});

test('the index is keyed by the lowercase address and skips empty names', () => {
  assert.equal(index.get('ada@example.test'), 'Ada Lovelace');
  assert.equal(index.has('nameless@example.test'), false);
  assert.equal(index.size, 2);
});

test('the reader displays and copies the original address without the display name', () => {
  assert.equal(mailboxAddress('"Ada Lovelace" <Ada+Mail@Example.test>'), 'Ada+Mail@Example.test');
  assert.equal(mailboxAddress('  Person@example.test  '), 'Person@example.test');
  assert.equal(mailboxAddress('  '), '');
});

test('addressOf reads the address out of "Name <address>" and plain forms', () => {
  assert.equal(addressOf('Ada <Ada@Example.test>'), 'ada@example.test');
  assert.equal(addressOf('  grace@example.test '), 'grace@example.test');
  assert.equal(addressOf('<x@y.test>'), 'x@y.test');
});

test('a known address shows its name, an unknown one its address', () => {
  assert.equal(displayName(index, 'ada@example.test'), 'Ada Lovelace');
  assert.equal(displayName(index, 'ADA@example.test'), 'Ada Lovelace', 'the lookup ignores case');
  assert.equal(displayName(index, 'stranger@example.test'), 'stranger@example.test');
  assert.equal(displayName(index, 'nameless@example.test'), 'nameless@example.test');
});

test('a name written in the recipient itself is used when the index has none', () => {
  assert.equal(displayName(index, 'Linus T <linus@example.test>'), 'Linus T');
  assert.equal(displayName(index, 'Someone Else <grace@example.test>'), 'Grace Hopper', 'the index wins');
});

test('the reader comes first and the rest are counted', () => {
  const addresses = Array.from({ length: 40 }, (_, i) => `person${String(i + 1).padStart(2, '0')}@example.test`);
  addresses[4] = 'Alex@Studio.test'; // the fifth recipient is the reader
  addresses[1] = 'grace@example.test';
  const view = recipientView(addresses, index, new Set(['alex@studio.test']), 'you');
  assert.deepEqual(view.shown, ['you', 'person01@example.test', 'Grace Hopper']);
  assert.equal(view.more, 37);
  assert.equal(view.all.length, 40);
  assert.equal(view.all[0], 'you');
  assert.equal(view.all.filter((name) => name === 'you').length, 1, 'the reader appears once');
});

test('several addresses of the reader are one person, and a repeated address is listed once', () => {
  const view = recipientView(
    ['a@mine.test', 'b@theirs.test', 'B@theirs.test', 'c@mine.test'],
    new Map(),
    new Set(['a@mine.test', 'c@mine.test']),
    'you',
  );
  assert.deepEqual(view.all, ['you', 'b@theirs.test']);
  assert.equal(view.more, 0);
});

test('a short list shows everyone and counts nothing', () => {
  const view = recipientView(['grace@example.test', 'x@y.test'], index, new Set(), 'you');
  assert.deepEqual(view.shown, ['Grace Hopper', 'x@y.test']);
  assert.equal(view.more, 0);
});

test('nobody to show is an empty view', () => {
  assert.deepEqual(recipientView([], index, new Set(), 'you'), { shown: [], more: 0, all: [] });
});

test('the number shown can be chosen', () => {
  const view = recipientView(['a@x.test', 'b@x.test', 'c@x.test', 'd@x.test'], new Map(), new Set(), 'you', 2);
  assert.deepEqual(view.shown, ['a@x.test', 'b@x.test']);
  assert.equal(view.more, 2);
});
