// Wave 7 (sync spec S6, S9): the consent line of «Before you connect», the menu of a mailbox in Settings → Accounts,
// «Mailbox synchronization» and the choice to revoke the access when a device is disabled.
// Synthetic data only; the preview plays the server.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const errors = [];
async function open(server) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US' });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(15000);
  await page.addInitScript((value) => (window.__previewServer = value), server);
  await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
  await page.getByRole('button', { name: /^New message/ }).waitFor();
  await page.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: /^Settings/ }).click();
  return { page, context };
}
async function connect(page) {
  await page.locator('.settings-nav').getByRole('button', { name: 'Compute', exact: true }).click();
  await page.getByRole('button', { name: 'Connect to a server', exact: true }).click();
  const form = page.getByRole('region', { name: 'Server connection' });
  await form.getByLabel('Server address').fill('https://calcolo.ufficio.it');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  return form;
}
async function signIn(page, form) {
  await form.getByRole('button', { name: 'I agree, continue', exact: true }).click();
  await form.getByLabel('Username or email').fill('mario');
  await form.getByLabel('Password', { exact: true }).fill('una password lunga');
  await form.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('User:')).toBeVisible();
}

const actions = (page) => page.getByRole('list', { name: 'Configured accounts' }).getByRole('button', { name: 'Actions for alex@studio-example.com' });
async function checkRemovalScope(page) {
  await actions(page).click();
  await page.getByRole('menuitem', { name: 'Remove the mailbox…' }).click();
  const question = page.getByRole('dialog', { name: 'Remove alex@studio-example.com from this computer?' });
  await expect(question).toContainText('Pending deliveries will be cancelled');
  await expect(question).toContainText('configuration is also removed from the Qamille server');
  await expect(question).toContainText('other computers you can choose to keep it');
  await expect(question).toContainText('Messages at your mail provider remain available');
  await question.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(actions(page)).toBeFocused();
}

try {
  {
    // A server without sync says nothing about mailboxes.
    const { page, context } = await open({ sync: { available: false, gmail: true } });
    await page.locator('.settings-nav').getByRole('button', { name: 'Accounts', exact: true }).click();
    await checkRemovalScope(page);
    const form = await connect(page);
    await expect(form.getByText(/mailboxes you connect/)).toHaveCount(0);
    console.log('PASS a server without sync adds no line to the consent');
    await context.close();
  }
  {
    const { page, context } = await open({ sync: { available: true, gmail: true, removals: ['old@gmail.com'] } });
    const form = await connect(page);
    await expect(form.getByText(/The mailboxes you connect, with their credentials, are saved on this server/)).toBeVisible();
    await signIn(page, form);
    await page.locator('.settings-nav').getByRole('button', { name: 'Accounts', exact: true }).click();
    const section = page.getByRole('region', { name: 'Mailbox synchronization' });
    await expect(section.getByRole('status')).toContainText(/On\./);
    await expect(section.getByRole('alert')).toContainText('old@gmail.com was removed or switched off on another computer');
    await section.getByRole('button', { name: 'Remove here too' }).click();
    const elsewhere = page.getByRole('dialog', { name: 'Remove old@gmail.com from this computer?' });
    await expect(elsewhere).toContainText('Downloaded mail and undoable actions will be removed from here');
    expect(await page.evaluate(() => (window.__previewCalls ?? []).includes('sync_resolve_removal'))).toBe(false);
    await elsewhere.getByRole('button', { name: 'Cancel', exact: true }).click();
    await section.getByRole('button', { name: 'Keep it only here' }).click();
    await expect(section.getByRole('alert')).toHaveCount(0);
    const general = section.getByRole('switch', { name: /Sync my mailboxes between my computers/ });
    await expect(general).toBeChecked();
    await general.uncheck({ force: true });
    await expect(section.getByRole('status')).toContainText('credentials remain on the server');
    await checkRemovalScope(page);
    await general.click({ force: true });
    await expect(general).toBeChecked();
    // Each mailbox has a switch of its own, in its menu.
    const shared = page.getByRole('menuitemcheckbox', { name: 'Sync between my computers' });
    for (const [was, now] of [['true', 'false'], ['false', 'true']]) {
      await actions(page).click();
      await expect(shared).toHaveAttribute('aria-checked', was);
      await shared.click();
      await expect(page.getByRole('list', { name: 'Configured accounts' }).getByText('Only on this computer')).toHaveCount(now === 'true' ? 0 : 1);
    }
    await checkRemovalScope(page);
    console.log('PASS consent line, status, removal scope and the switches');
    // Disabling another device offers to revoke the access.
    await page.locator('.settings-nav').getByRole('button', { name: 'Compute', exact: true }).click();
    await page.getByRole('listitem').filter({ hasText: 'Portatile di casa' }).getByRole('button', { name: 'Disable' }).click();
    // Sigrid's question, named by its title, with the choice to revoke inside it.
    const group = page.getByRole('dialog', { name: 'Disable "Portatile di casa"?' });
    await expect(group.getByRole('checkbox', { name: "Revoke the mailboxes' access" })).toBeChecked();
    await page.evaluate(() => { window.__previewCommandFail = { server_devices: 'List unavailable' }; });
    await group.getByRole('button', { name: 'Disable', exact: true }).click();
    await expect(page.getByText('Portatile di casa')).toHaveCount(0);
    await expect(page.getByText(/access revoked/)).toBeVisible();
    await expect(page.getByText('List unavailable').first()).toBeVisible();
    assert.deepEqual(await page.evaluate(() => window.__previewCalls.filter((command) =>
      ['server_revoke_device', 'sync_revoke_all', 'server_devices'].includes(command)).slice(-3)),
      ['server_revoke_device', 'sync_revoke_all', 'server_devices']);
    console.log('PASS disabling a device revokes the mailboxes and says what to do next');
    await context.close();
  }
  {
    const { page, context } = await open({ sync: { available: true, gmail: true, revoke: 'failed' } });
    const form = await connect(page);
    await signIn(page, form);
    await page.getByRole('listitem').filter({ hasText: 'Portatile di casa' }).getByRole('button', { name: 'Disable' }).click();
    await page.getByRole('dialog', { name: 'Disable "Portatile di casa"?' }).getByRole('button', { name: 'Disable', exact: true }).click();
    await expect(page.getByText('Portatile di casa')).toHaveCount(0);
    await expect(page.getByText(/revocation not done/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Permissions of your Google account' })).toBeVisible();
    console.log('PASS a failed revocation is reported as not done, with the way out');
    // The way out opens in the system browser: the click is never left to the page (the desktop
    // webview would deny the new window and do nothing), and no window of the app's own opens.
    await page.evaluate(() => {
      window.__clicks = [];
      window.__opened = [];
      document.addEventListener('click', (event) => window.__clicks.push(event), true);
      window.open = (address) => (window.__opened.push(String(address)), null);
    });
    const pages = context.pages().length;
    await page.getByRole('link', { name: 'Permissions of your Google account' }).click();
    await expect.poll(() => page.evaluate(() => window.__previewCalls.includes('open_link'))).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__opened)).toEqual(['https://myaccount.google.com/permissions']);
    expect(await page.evaluate(() => window.__clicks.map((event) => event.defaultPrevented))).toEqual([true]);
    expect(context.pages().length).toBe(pages);
    console.log('PASS the way out opens in the system browser, never in the page');
    await context.close();
  }
  if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
  console.log('mailbox sync UI: all checks pass');
} finally {
  await browser.close();
}
