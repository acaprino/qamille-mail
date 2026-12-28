// Real account settings with synthetic OAuth completion; never contacts Google.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

import { explainMotion } from './support/explain-motion.mjs';
const base = process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:5187';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.addInitScript(() => {
  window.signInCalls = [];
  window.signInNotices = [];
  window.workspaceChanges = 0;
  if (window.location.search.includes('preview')) return;
  window.isTauri = true;
  window.__TAURI_INTERNALS__ = {
    invoke(command, args = {}) {
      window.signInCalls.push({ command, args: structuredClone(args) });
      if (command === 'open_link') return Promise.resolve(null);
      if (command === 'app_edition' && window.location.search.includes('professional')) return Promise.resolve({ kind: 'professional', server: null });
      if (command === 'cancel_google_sign_in') {
        window.finishGoogleSignIn?.(window.location.search.includes('late') ? null : 'Sign-in stopped.');
        return Promise.resolve(null);
      }
      if (command !== 'connect_google') return Promise.reject(new Error(`Unexpected command: ${command}`));
      return new Promise((resolve, reject) => {
        window.finishGoogleSignIn = message => message ? reject(new Error(message)) : resolve(null);
      });
    },
  };
});
await page.route('**/__google-sign-in-test*', route => route.fulfill({
  contentType: 'text/html',
  body: `<!doctype html><html><head><link rel="stylesheet" href="/src/styles.css"></head><body><main id="fixture"></main><script type="module">
    const { mount, unmount } = await import('/tests/support/react-mount.js');
    const { setLanguageChoice } = await import('/src/lib/i18n.ts');
    const { default: Component } = await import('/src/components/Settings.tsx');
    setLanguageChoice('en');
    const workspace = { accounts: [], counts: {}, labels: [], signatures: [], drafts: [], undo_actions: [],
      has_ai_key: false, has_google_secret: false,
      settings: { user_name: 'Synthetic', signature: '', ai_provider: 'Offline', ai_base_url: '', ai_model: '', auto_classify: true,
        auto_tag: true, block_remote_images: true, strip_link_tracking: true, mcp_access: 'Triage', dark: false, push_labels: false, google_client_id: '', time_zone: '', locale: '',
        undo_seconds: 10 } };
    const panel = { current: null };
    const mountSettings = () => mount(Component, { target: document.querySelector('#fixture'), props: { workspace, ref: panel,
      professional: window.location.search.includes('professional'),
      changed: () => window.workspaceChanges++, notify: (message, error) => { if (!/^Unexpected command: /.test(message)) window.signInNotices.push({ message, error: !!error }); } } });
    let component = mountSettings();
    window.selectAccounts = () => panel.current.showSection('Accounts');
    window.setSync = (reconnect, oauth_client_id = 'synthetic.apps.googleusercontent.com') => component.update({ ...component.props,
      workspace: { ...workspace, accounts: ['offline', 'expired', 'other', 'sample'].map((name, id) => ({
        id, name, email: name + '@example.test', color: [0, 0, 0], kind: id === 3 ? 'Sample' : 'Gmail', oauth_client_id,
      })) },
      syncStatus: { revision: reconnect ? 1 : 2, accounts: [
        { account_id: 1, phase: reconnect ? 'error' : 'complete', errors: reconnect ? ['synthetic'] : [], needs_reconnect: reconnect, added: 0 },
        { account_id: 0, phase: 'error', errors: ['offline'], needs_reconnect: false, added: 0 },
      ] },
    });
    window.remountSettings = async () => { await unmount(component); component = mountSettings(); };
  </script></body></html>`,
}));

// The first screen of an app without mailboxes.
await page.route('**/__first-mailbox-test*', route => route.fulfill({
  contentType: 'text/html',
  body: `<!doctype html><html><head><link rel="stylesheet" href="/src/styles.css"></head><body><main id="fixture"></main><script type="module">
    const { mount } = await import('/tests/support/react-mount.js');
    const { setLanguageChoice } = await import('/src/lib/i18n.ts');
    const { default: Component } = await import('/src/components/ConnectMailbox.tsx');
    setLanguageChoice('en');
    mount(Component, { target: document.querySelector('#fixture'), props: { connected: () => window.workspaceChanges++, otherWays: () => {} } });
  </script></body></html>`,
}));

const dialog = () => page.getByRole('dialog', { name: 'Sign in with Google', exact: true });
const add = () => page.getByRole('button', { name: 'Add account', exact: true });
const adding = () => page.getByRole('dialog', { name: 'Add an account', exact: true });
// «Add account» asks for the kind first: Google opens its page at once.
async function signIn() {
  await add().click();
  await adding().getByRole('button', { name: /^Google/ }).first().click();
  await expect(dialog()).toBeVisible();
}
// The Settings page reads its own status when it opens: those reads are not what this test is about.
const STATUS = ['notifications_get', 'mail_handler_status', 'close_to_tray_get', 'autostart_status', 'app_edition', 'server_llm_status', 'sync_status', 'vault_status'];
const calls = () => page.evaluate((status) => window.signInCalls.map(call => call.command).filter((command) => !status.includes(command)), STATUS);
async function openAccounts(query = '') {
  await page.goto(`${base}/__google-sign-in-test${query}`);
  // The host normally owns the sidebar. This component fixture mounts only the settings panel.
  await page.waitForFunction(() => !!window.selectAccounts);
  await page.evaluate(() => window.selectAccounts());
}

try {
  await openAccounts();
  await expect(add()).toBeVisible({ timeout: 3000 });
  await expect(page.getByRole('textbox', { name: 'Google desktop client ID', exact: true })).toBeHidden();
  await expect(page.getByLabel('Google client secret', { exact: true })).toBeHidden();
  await signIn();
  await expect(dialog()).toBeVisible();
  await expect(adding()).toHaveCount(0);
  await expect(dialog()).toContainText(/browser/i);
  assert.deepEqual(await calls(), ['connect_google'], 'Sign-in does not require saving settings');
  await dialog().getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(dialog()).toBeHidden();
  // Closing with a button must not drop the focus on <body> (Modal returns it to the opener).
  assert.notEqual(await page.evaluate(() => document.activeElement?.tagName), 'BODY', 'focus is not lost when the dialog closes');
  const progress =page.getByRole('button', { name: 'Show sign-in progress', exact: true });
  await progress.click();
  await expect(dialog()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog()).toBeHidden();
  await progress.click();
  assert.deepEqual(await calls(), ['connect_google'], 'Hiding and reopening must not launch another OAuth request');
  await page.evaluate(() => window.finishGoogleSignIn());
  await expect(dialog()).toBeHidden();
  await expect(add()).toBeEnabled();
  assert.equal(await page.evaluate(() => window.workspaceChanges), 1);
  assert.deepEqual(await page.evaluate(() => window.signInNotices), [{ message: 'Google account connected', error: false }]);
  console.log('PASS direct Google sign-in, waiting dialog, hide/reopen and successful refresh');

  await openAccounts('?failure');
  await signIn();
  await page.evaluate(() => window.finishGoogleSignIn('Synthetic Google sign-in failed'));
  await expect(dialog().getByRole('alert')).toContainText('Synthetic Google sign-in failed');
  await dialog().getByRole('button', { name: 'How to set up Google sign-in', exact: true }).click();
  await expect(dialog()).toBeHidden();
  const setup = page.getByRole('dialog', { name: 'How to set up Google sign-in', exact: true });
  await expect(setup).toBeVisible();
  await expect(setup.locator('ol > li')).toHaveCount(5);
  const projectUrl = 'https://console.cloud.google.com/projectcreate';
  await setup.locator(`a[href="${projectUrl}"]`).click();
  assert.deepEqual(await page.evaluate(() => window.signInCalls.at(-1)), {
    command: 'open_link', args: { url: projectUrl },
  });
  const enter = setup.getByRole('button', { name: 'Enter credentials', exact: true });
  try {
    await enter.click({ timeout: 5000 });
  } catch (error) {
    console.log('MOTION', JSON.stringify(await explainMotion(enter)));
    throw error;
  }
  await expect(setup).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'Google desktop client ID', exact: true })).toBeVisible();
  await expect(page.getByLabel('Google client secret', { exact: true })).toBeVisible();
  assert.deepEqual(await calls(), ['connect_google', 'open_link'], 'Setup guide must not save or start sign-in automatically');
  console.log('PASS failed sign-in links to five-step setup guide and credential entry');

  await openAccounts('?retry');
  await signIn();
  await page.evaluate(() => window.finishGoogleSignIn('Synthetic Google sign-in failed'));
  await expect(dialog().getByRole('alert')).toContainText('Synthetic Google sign-in failed');
  await dialog().getByRole('button', { name: 'Try again', exact: true }).click();
  assert.deepEqual(await calls(), ['connect_google', 'connect_google']);
  await expect(dialog().getByRole('alert')).toHaveCount(0);
  await page.evaluate(() => window.finishGoogleSignIn());
  await expect(dialog()).toBeHidden();
  assert.equal(await page.evaluate(() => window.workspaceChanges), 1);
  console.log('PASS failed sign-in remains actionable and retry completes once');

  await openAccounts('?reconnect');
  await page.evaluate(() => window.setSync(true));
  const accounts = page.getByRole('list', { name: 'Configured accounts' });
  await expect(accounts.getByText('Sample', { exact: true })).toHaveCount(1);
  await expect(accounts.getByText('Sync incomplete', { exact: true })).toHaveCount(1);
  await expect(accounts.getByText('Connected', { exact: true })).toHaveCount(0);
  const reconnect = accounts.getByRole('button', { name: /Reconnect/ });
  await expect(reconnect).toHaveAccessibleName('Reconnect expired@example.test');
  await reconnect.click();
  await page.evaluate(() => window.finishGoogleSignIn('Synthetic failure'));
  await dialog().getByRole('button', { name: 'Try again', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.signInCalls.filter(c => c.command === 'connect_google').map(c => c.args.loginHint)),
    ['expired@example.test', 'expired@example.test']);
  await page.evaluate(() => window.finishGoogleSignIn());
  await expect(dialog()).toBeHidden();
  await page.evaluate(() => window.setSync(false));
  await expect(reconnect).toHaveCount(0);
  await expect(accounts.getByText('Sync incomplete', { exact: true })).toHaveCount(1);
  console.log('PASS reconnect is per mailbox, keeps its login hint on retry and clears on a clean sync');

  await openAccounts('?app-password');
  await page.evaluate(() => window.setSync(true, ''));
  await reconnect.click();
  const renewing = page.getByRole('dialog', { name: 'Reconnect expired@example.test', exact: true });
  await expect(renewing.getByLabel(/^Email/)).toHaveValue('expired@example.test');
  await expect(renewing.getByLabel(/^App password/)).toHaveValue('');
  assert.deepEqual(await calls(), [], 'The browser has nothing to ask');
  console.log('PASS a mailbox with an app password asks for the new one');

  await openAccounts('?guide');
  await add().click();
  await adding().getByRole('button', { name: 'How to set up Google sign-in', exact: true }).click();
  await expect(setup).toBeVisible();
  await expect(setup.locator('ol > li')).toHaveCount(5);
  await expect(setup.locator(`a[href="${projectUrl}"]`)).toBeVisible();
  await expect(setup.locator('a[href="https://developers.google.com/identity/protocols/oauth2/native-app"]')).toBeVisible();
  assert.deepEqual(await calls(), [], 'Opening setup does not launch OAuth or save settings');
  await setup.getByRole('button', { name: 'Enter credentials', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Google desktop client ID', exact: true })).toBeVisible();
  assert.deepEqual(await calls(), []);
  console.log('PASS setup is accessible directly from Accounts without starting sign-in');

  await openAccounts('?remount');
  await signIn();
  await dialog().getByRole('button', { name: 'Hide', exact: true }).click();
  await page.evaluate(() => window.remountSettings());
  await page.evaluate(() => window.selectAccounts());
  await signIn();
  await expect(dialog()).toBeVisible();
  assert.deepEqual(await calls(), ['connect_google'], 'Returning to Settings must reuse the pending OAuth request');
  await page.evaluate(() => window.finishGoogleSignIn());
  await expect(dialog()).toBeHidden();
  await expect(add()).toBeEnabled();
  assert.equal(await page.evaluate(() => window.workspaceChanges), 1, 'A pending sign-in completed after remount refreshes the workspace once');
  console.log('PASS returning to Settings reuses the pending sign-in without opening another browser');

  for (const failure of [null, 'Synthetic Google sign-in failed']) {
    await openAccounts('?closed');
    await signIn();
    await dialog().getByRole('button', { name: 'Hide', exact: true }).click();
    await page.evaluate(() => window.remountSettings());
    await page.evaluate((message) => window.finishGoogleSignIn(message), failure);
    await expect.poll(() => page.evaluate(() => window.signInNotices))
      .toEqual([{ message: failure ?? 'Google account connected', error: !!failure }]);
    assert.equal(await page.evaluate(() => window.workspaceChanges), failure ? 0 : 1);
  }
  console.log('PASS a sign-in that ends after the settings are closed still says how it went');

  await openAccounts('?professional');
  // The app tells the settings its edition: no link to the guide.
  await add().click();
  await expect(adding().getByRole('button', { name: /^Google/ }).first()).toBeVisible();
  await expect(adding().getByRole('button', { name: 'How to set up Google sign-in', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(adding()).toHaveCount(0);
  await signIn();
  await page.evaluate(() => window.finishGoogleSignIn('Synthetic Google sign-in failed'));
  await expect(dialog().getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await expect(dialog().getByRole('button', { name: 'How to set up Google sign-in', exact: true })).toHaveCount(0);
  console.log('PASS Professional offers no guide to a Google client of its own');

  await page.goto(`${base}/__first-mailbox-test`);
  const connect = page.getByRole('button', { name: 'Connect a Google account', exact: true });
  await connect.click();
  await page.getByRole('button', { name: 'Cancel sign-in', exact: true }).click();
  await expect(connect).toBeEnabled();
  await expect(page.getByText(/Sign-in stopped/)).toHaveCount(0);
  await connect.click();
  await page.evaluate(() => window.finishGoogleSignIn());
  await expect.poll(() => page.evaluate(() => window.workspaceChanges)).toBe(1);
  console.log('PASS the first screen can stop waiting for Google and start again');

  await openAccounts('?cancel');
  await signIn();
  await dialog().getByRole('button', { name: 'Cancel sign-in', exact: true }).click();
  await expect(dialog()).toBeHidden();
  await expect(add()).toBeEnabled();
  assert.deepEqual(await calls(), ['connect_google', 'cancel_google_sign_in']);
  assert.deepEqual(await page.evaluate(() => window.signInNotices), [], 'A cancelled sign-in is not an error');
  assert.equal(await page.evaluate(() => window.workspaceChanges), 0);
  await signIn();
  assert.deepEqual(await calls(), ['connect_google', 'cancel_google_sign_in', 'connect_google'], 'After cancelling, a new sign-in can start');
  await page.evaluate(() => window.finishGoogleSignIn());
  await expect(dialog()).toBeHidden();
  console.log('PASS cancelling a waiting sign-in closes it quietly and a new one can start');

  await openAccounts('?late');
  await signIn();
  await dialog().getByRole('button', { name: 'Cancel sign-in', exact: true }).click();
  await expect(dialog()).toBeHidden();
  assert.equal(await page.evaluate(() => window.workspaceChanges), 1);
  assert.match(await page.evaluate(() => window.signInNotices.at(-1).message), /already confirmed/);

  await openAccounts('?italian');
  await page.evaluate(async () => {
    const { setLanguageChoice } = await import('/src/lib/i18n.ts');
    setLanguageChoice('it');
  });
  await page.getByRole('button', { name: 'Aggiungi account', exact: true }).click();
  await page.getByRole('button', { name: "Come attivare l'accesso Google", exact: true }).click();
  const italianGuide = page.getByRole('dialog', { name: "Come attivare l'accesso Google", exact: true });
  await expect(italianGuide).toBeVisible();
  await expect(italianGuide.locator('ol > li')).toHaveCount(5);
  await expect(italianGuide).toContainText('Crea il progetto Qamille');
  await expect(italianGuide.getByRole('button', { name: 'Inserisci credenziali', exact: true })).toBeVisible();
  await page.screenshot({ path: '../checks/google-setup-guide.png' });
  console.log('PASS Italian setup guide renders; screenshot saved to checks/google-setup-guide.png');

  await openAccounts('?preview');
  await signIn();
  await expect(dialog().getByRole('alert')).toContainText(/desktop app|preview/i);
  assert.equal(await page.evaluate(() => window.workspaceChanges), 0);
  assert.equal(await page.evaluate(() => window.signInNotices.some(notice => !notice.error)), false);
  assert.deepEqual(await calls(), []);
  assert.deepEqual(errors, []);
  console.log('PASS browser preview cannot report a real account connected');
} finally {
  await browser.close();
}
