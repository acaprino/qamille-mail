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
const { PEC_PROVIDERS, isReceipt, passwordHelp, pecForm, pecLabel, pecMailbox, providerHelp, providerOf, usernameHelp } = await import('../src/lib/pec.ts');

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

test('a mailbox is ready with an address, a password and servers that can be reached', () => {
  const typed = { ...pecForm(), email: 'studio@pec.example', password: 'segreta' };
  assert.deepEqual(pecMailbox(typed), { name: '', email: 'studio@pec.example', username: '', password: 'segreta', ...PEC_PROVIDERS[0].servers });
  assert.equal(pecMailbox({ ...typed, password: '' }), null);
  const other = { ...typed, provider: 'other', imapHost: ' imap.studio.example ', smtpHost: 'smtp.studio.example' };
  assert.equal(pecMailbox(other).imapHost, 'imap.studio.example');
  assert.equal(pecMailbox(other).imapPort, 993);
  for (const wrong of [{ imapHost: '' }, { smtpHost: ' ' }, { imapPort: '0' }, { smtpPort: '70000' }, { smtpPort: 'x' }]) assert.equal(pecMailbox({ ...other, ...wrong }), null);
});

test('the form that renews a password keeps what the mailbox already has', () => {
  const account = { name: 'Studio', email: 'studio@pec.example', username: 'M7B123', imap_host: 'mbox.cert.legalmail.it', imap_port: 993, smtp_host: 'sendm.cert.legalmail.it', smtp_port: 465 };
  const { provider, name, email, username, password } = pecForm(account);
  assert.deepEqual([provider, name, email, username, password], ['legalmail', 'Studio', 'studio@pec.example', 'M7B123', '']);
  assert.equal(pecForm({ ...account, username: account.email }).username, '', 'the address is not repeated as the user name');
});

test('a connected mailbox is recognized by its server', () => {
  for (const { id, servers } of PEC_PROVIDERS) assert.equal(providerOf({ imap_host: servers.imapHost }), id);
  assert.equal(providerOf({ imap_host: 'imap.studio.example' }), 'other');
});

test('Poste has two certified services, and each is a choice with its own servers', () => {
  const on = (host) => ({ imapHost: host, imapPort: 993, smtpHost: host, smtpPort: 465 });
  const poste = PEC_PROVIDERS.filter(({ name }) => name.includes('Poste Italiane')).map(({ name, servers }) => [name, servers]);
  assert.deepEqual(poste, [
    ['Postecertifica (Poste Italiane)', on('mail.postecertifica.it')],
    ['Postecert (Poste Italiane)', on('mail.postecert.it')],
  ]);
});

test('the help tells the two services of Poste apart, which password each wants and where to make a new one', () => {
  const [certifica, cert] = ['mail.postecertifica.it', 'mail.postecert.it'].map((imap_host) => providerOf({ imap_host }));
  assert.match(passwordHelp(certifica), /^It is not the webmail one\b.*postel\.poste\.it\/postecertifica\/dashboard.*every 90 days/);
  assert.match(passwordHelp(cert), /^It is the webmail one\b.*webmail\.postecert\.it.*after a few minutes/);
  assert.match(usernameHelp(certifica), /^Leave it blank\b.*usually the PEC address, not your poste\.it user name/, 'its webmail opens with the account of poste.it');
  for (const id of [certifica, cert]) assert.match(providerHelp(id), /@postecertifica\.it belong to Postecertifica, the others usually to Postecert\./);
  assert.equal(providerHelp('aruba'), undefined);
});

test('a Postecert mailbox connected by hand is recognized, and its new password goes to the same servers', () => {
  const account = { name: 'Studio', email: 'studio@pec.example', username: 'studio@pec.example', imap_host: 'mail.postecert.it', imap_port: 993, smtp_host: 'mail.postecert.it', smtp_port: 465 };
  const form = pecForm(account);
  assert.equal(form.provider, 'postecert');
  const { imapHost, imapPort, smtpHost, smtpPort } = pecMailbox({ ...form, password: 'segreta' });
  assert.deepEqual([imapHost, imapPort, smtpHost, smtpPort], [account.imap_host, account.imap_port, account.smtp_host, account.smtp_port]);
});

test('Aruba alternate servers stay in place on reconnect and do not match an unrelated domain', () => {
  const account = { email: 'studio@pec.example', imap_host: 'imap.pec.it', imap_port: 993, smtp_host: 'smtp.pec.it', smtp_port: 465 };
  const form = pecForm(account);
  assert.equal(form.provider, 'aruba');
  assert.equal(providerOf({ imap_host: 'imap.pec.it.example' }), 'other');
  const same = pecMailbox({ ...form, password: 'synthetic' });
  assert.equal(same.imapHost, account.imap_host);
  assert.equal(same.smtpHost, account.smtp_host);
  const changed = pecMailbox({ ...form, password: 'synthetic', provider: 'legalmail' });
  assert.equal(changed.imapHost, 'mbox.cert.legalmail.it');
  assert.equal(changed.smtpHost, 'sendm.cert.legalmail.it');
});

test('Namirial explains the application password used for two-step verification', () => {
  assert.match(passwordHelp('namirial'), /two-step verification.*90 days/i);
});

test('switching Poste services uses only the explicitly selected servers', () => {
  const account = { email: 'studio@pec.example', imap_host: 'mail.postecertifica.it', imap_port: 993, smtp_host: 'mail.postecertifica.it', smtp_port: 465 };
  const form = { ...pecForm(account), password: 'synthetic' };
  const same = pecMailbox(form);
  const changed = pecMailbox({ ...form, provider: 'postecert' });
  assert.equal(same.imapHost, 'mail.postecertifica.it');
  assert.equal(same.smtpHost, 'mail.postecertifica.it');
  assert.equal(changed.imapHost, 'mail.postecert.it');
  assert.equal(changed.smtpHost, 'mail.postecert.it');
});

test('Register.it keeps distinct and custom servers and ports on reconnect', () => {
  for (const [incoming, outgoing, provider] of [
    ['imap.pec-email.com', 'smtp.pec-email.com', 'register'],
    ['mx.pec-email.com', 'mx.pec-email.com', 'other'],
  ]) {
    const form = pecForm({ email: 'office@example.org', imap_host: incoming, imap_port: 1993, smtp_host: outgoing, smtp_port: 1465 });
    assert.equal(form.provider, provider);
    const saved = pecMailbox({ ...form, password: 'synthetic' });
    assert.deepEqual([saved.imapHost, saved.smtpHost, saved.imapPort, saved.smtpPort], [incoming, outgoing, 1993, 1465]);
  }
});
