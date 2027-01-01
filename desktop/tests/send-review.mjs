// The question before a send (PU04, PU07 and PU09 of docs/playbook/posta-uso-quotidiano.md), on the preview: its rules are
// a sample of the core's, tested in app/tests/send_review.rs. The preview's file picker is always cancelled.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { settled } from './support/composer.mjs';
import { undoButton } from './support/undo.mjs';

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const composer = page.getByRole('tabpanel');
const to = composer.getByRole('combobox', { name: 'To', exact: true });
const subject = composer.getByRole('textbox', { name: 'Subject', exact: true });
const text = composer.getByRole('textbox', { name: 'Message body' });
const send = composer.getByRole('button', { name: 'Send', exact: true });
const question = page.getByRole('dialog', { name: 'Check your message?' });
const inQuestion = (name) => question.getByRole('button', { name, exact: true });
const undo = undoButton(page);
const front = page.locator('[role="tabpanel"]:not([hidden]) [contenteditable="true"]');
/** Sends the draft in front and holds the core's answer until `answer`: the person goes on with another one meanwhile. */
async function sendHeld() {
  await page.evaluate(() => {
    window.__previewCalls = [];
    window.__previewCommandBarrier = { queue_draft_action: new Promise((resolve) => { window.answerSend = resolve; }) };
  });
  await send.click();
  await page.waitForFunction(() => window.__previewCalls.includes('queue_draft_action'));
  await page.evaluate(() => { window.__previewCommandBarrier = {}; });
}
const answer = () => page.evaluate(() => window.answerSend());
/** A new draft in front: the one that is leaving stays there until this one has opened. */
async function newMessage() {
  await page.getByRole('button', { name: /^New message/ }).click();
  await expect(front).toHaveText('');
}

try {
  await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
  await page.getByRole('button', { name: /^New message/ }).click();
  await to.fill('sample@example.com');
  await settled(to);
  await text.fill('Please find attached the contract');
  await text.press('Control+a');

  await send.focus();
  await page.keyboard.press('Enter');
  await expect(question.getByText('The text mentions an attachment, but the draft has no files.')).toBeVisible();
  await expect(question.getByText('The message has no subject.')).toBeVisible();
  await expect(inQuestion('Attach files'), 'the focus starts on a correction').toBeFocused();
  await inQuestion('Attach files').click();
  await expect(question).toHaveCount(0);
  await expect(text, 'a cancelled picker goes back to the text').toBeFocused();
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Please find attached the contract');
  await expect(undo).toHaveCount(0);

  await send.click();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(composer, 'Esc closes the question, not the draft').toBeVisible();

  await send.click();
  await inQuestion('Add subject').click();
  await expect(subject).toBeFocused();
  await page.keyboard.type('OK');
  await send.click();
  await expect(question.getByText('The message has no subject.')).toHaveCount(0);
  await inQuestion('Back to draft').click();
  await expect(subject).toHaveValue('OK');
  await expect(undo).toHaveCount(0);

  await send.click();
  await inQuestion('Send anyway').dblclick();
  await expect(composer).toHaveCount(0);
  await expect(undo, 'a double click queues one send').toHaveCount(1);
  await undo.click();
  await expect(subject).toHaveValue('OK');
  await expect(text).toContainText('Please find attached the contract');

  // The person goes on with another draft while this one leaves: its question brings it back in front.
  await settled(to);
  await subject.fill('');
  await sendHeld();
  await newMessage();
  await answer();
  await expect(question.getByText('The message has no subject.')).toBeVisible();
  await expect(front).toContainText('Please find attached the contract');
  await expect(inQuestion('Attach files'), 'the focus is in the question, not in the draft behind it').toBeFocused();
  await inQuestion('Back to draft').click();
  await expect(subject).toBeFocused();
  await expect(text).toContainText('Please find attached the contract');

  // Two sent one after the other: the first question stays, over its own draft, and the other comes when it is answered.
  await sendHeld();
  await page.getByRole('tablist', { name: 'Draft tabs' }).getByRole('tab').last().click();
  await expect(front).toHaveText('');
  await to.fill('sample@example.com');
  await settled(to);
  await text.fill('See attached');
  await send.click();
  await expect(question).toBeVisible();
  await answer();
  await expect(page.locator('.composer-dock [role="tab"]').first()).toHaveAttribute('title', /A question before the send$/);
  await expect(front).toHaveText('See attached');
  await expect(question).toHaveCount(1);
  await inQuestion('Send anyway').click();
  await expect(front).toContainText('Please find attached the contract');
  await expect(inQuestion('Attach files')).toBeFocused();
  await inQuestion('Back to draft').click();
  await expect(question).toHaveCount(0);

  // Answered with «Back to draft», that first draft stays in front: the other question comes when a third one takes its place.
  await sendHeld();
  await newMessage();
  await to.fill('sample@example.com');
  await settled(to);
  await text.fill('See attached');
  await send.click();
  await expect(question).toBeVisible();
  await answer();
  await expect(page.locator('.composer-dock [role="tab"]').first()).toHaveAttribute('title', /A question before the send$/);
  await expect(front).toHaveText('See attached');
  await inQuestion('Back to draft').click();
  await expect(question).toHaveCount(0);
  await page.getByRole('button', { name: /^New message/ }).click();
  await expect(front).toContainText('Please find attached the contract');
  await expect(inQuestion('Attach files')).toBeFocused();
  await inQuestion('Back to draft').click();
  await expect(question).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log('PASS one question before a send, its corrections, and one queued message');
} finally {
  await browser.close();
}
