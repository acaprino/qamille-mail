// Manual Windows E2E on the packaged self-hosted application. No mail or files from a user.
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launchNative, root } from './support/native-app.mjs';
import { undoButton } from './support/undo.mjs';

const store = JSON.parse(await fs.readFile(path.join(root, 'desktop/src/lib/sample.json'), 'utf8'));
assert.ok(store.accounts.length && store.accounts.every((a) => a.kind === 'Sample' && !a.smtp_host && !a.imap_host));
assert.equal(store.settings.ai_provider, 'Offline');
assert.equal((store.outbox ?? []).length, 0);
store.settings.undo_seconds = 5;
let session = await launchNative('mail-lifecycle', { store });
const { page, invoke } = session;
const subject = 'QA · Proposta ricevuta';
const body = 'Ricevuto, allego la convocazione.';
const recipient = 'qa@example.invalid';
const original = store.emails.find((mail) => mail.id === 4);
const row = (title) => page.locator('.mail-row', { hasText: title }).locator('[data-mail-open]');
const folder = (name) => page.locator('[data-slot="sidebar"]').getByRole('button', { name }).click();
const composer = page.getByRole('tabpanel');
const send = () => composer.getByRole('button', { name: 'Send', exact: true }).click();
const files = composer.locator('[data-compose-attachments] [data-slot=item-row]');
const sentCopies = async () => {
  const page = await session.invoke('list_mail', { query: { folder: 'Sent', threads: false, offset: 0, limit: 60, search: '' } });
  return page.items.filter((item) => item.subject === subject);
};
const matchingDrafts = async () => (await session.invoke('workspace_snapshot')).drafts.filter(d => d.subject === subject);

try {
  await row('Q4 proposal').click();
  const reader = page.getByRole('region', { name: 'Reading pane' });
  await reader.getByRole('button', { name: /Q4-proposal\.txt/ }).click();
  const preview = page.getByRole('dialog', { name: 'Q4-proposal.txt' });
  await expect(preview).toContainText('48,000 EUR');
  await preview.getByRole('button', { name: 'Close attachment' }).click();
  await expect(preview).toBeHidden();

  await page.getByRole('button', { name: /^New message/ }).click();
  await composer.getByRole('combobox', { name: 'To', exact: true }).fill(recipient);
  await composer.getByRole('textbox', { name: 'Subject', exact: true }).fill(subject);
  const editor = composer.getByRole('textbox', { name: 'Message body' });
  await editor.fill(body);
  await row(original.subject).dragTo(editor, { sourcePosition: { x: 12, y: 12 } });
  await expect(files).toHaveCount(1);
  await expect(files).toContainText(/\.eml/);
  const filename = await files.innerText();
  await composer.getByRole('button', { name: 'Save and close draft' }).click();
  await expect(composer).toHaveCount(0);
  const saved = await matchingDrafts();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].attachments.length, 1);
  await folder(/^Drafts\s*\d*$/);
  await page.getByRole('button', { name: /QA · Proposta ricevuta/ }).first().click();
  await expect(files).toHaveText(filename);
  await expect(editor).toContainText(body);

  await send();
  const undo = undoButton(page, 'QA · Proposta ricevuta');
  await undo.click({ timeout: 3500 });
  await expect(files).toHaveText(filename);
  await expect(editor).toContainText(body);
  assert.deepEqual(await sentCopies(), []);
  const restored = await matchingDrafts();
  assert.deepEqual(restored.map(d => d.id), [saved[0].id]);
  assert.deepEqual(restored[0].attachments, saved[0].attachments);
  await send();
  await expect(undo).toBeVisible();
  await expect.poll(async () => (await sentCopies()).length, { timeout: 20000 }).toBe(1);
  const [copy] = await sentCopies();
  const mail = await invoke('read_mail', { id: copy.id });
  assert.equal(mail.attachments.length, 1);
  assert.ok(mail.body.includes(body));
  assert.deepEqual(mail.to, [recipient]);
  assert.deepEqual(await matchingDrafts(), []);

  await folder(/^Sent\s*\d*$/);
  await row(subject).click();
  await reader.getByRole('button', { name: /\.eml/ }).click();
  const eml = page.getByRole('dialog', { name: mail.attachments[0].name });
  await expect(eml.getByRole('heading', { name: original.subject, exact: true })).toBeVisible();
  await eml.getByRole('button', { name: 'Close attachment' }).click();
  assert.deepEqual(session.pageErrors, []);
  await session.stop();
  session = await session.relaunch();
  await expect(session.page.locator('.mail-list')).toBeVisible();
  assert.deepEqual((await sentCopies()).map(d => d.id), [copy.id]);
  assert.deepEqual(await matchingDrafts(), []);
  const persisted = await session.invoke('read_mail', { id: copy.id });
  assert.equal(persisted.body, mail.body);
  assert.deepEqual(persisted.attachments, mail.attachments);
  assert.deepEqual(session.pageErrors, []);
  console.log('PASS Sample: read TXT, attach EML, reopen draft, undo, deliver once and read the attached message');
} finally {
  await session.stop();
}
