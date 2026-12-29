// Access wave 2 (spec A6, A8): the sign-in screen of the Professional build. The Professional app needs an
// account (owner, 2026-11-19): signing in with an existing account, no way past the screen without one (not
// with the server down either: «Retry»), a card in the middle of the window, «Cancel» back to the screen, a
// start with a session straight to the mail, signing out back to the screen, no address field anywhere; the
// self-hosted build has no sign-in screen.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';

// With QAMILLE_SHOTS_DIR set (CI), the screens are also saved there to be looked at.
const shots = process.env.QAMILLE_SHOTS_DIR;
if (shots) mkdirSync(shots, { recursive: true });
async function shoot(page, name) {
  if (!shots) return;
  for (const [width, height] of [[1280, 800], [960, 680]]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: path.join(shots, `${name}-${width}x${height}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const errors = [];
async function start(server, { hold, fail } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(15000);
  await page.addInitScript(({ server, hold, fail }) => {
    window.__previewServer = server;
    if (hold && !sessionStorage.getItem('startup-hold-used')) {
      sessionStorage.setItem('startup-hold-used', 'true');
      window.__previewCommandBarrier = {
        [hold]: new Promise((resolve) => { window.releaseStartup = resolve; }),
      };
    }
    if (fail) window.__previewCommandFail = { [fail]: 'Startup IPC interrupted' };
    // Keep even a shell that React inserted and removed before the next Playwright assertion.
    window.mailboxWasVisible = false;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches('.app-shell') || node.querySelector('.app-shell'))) {
            window.mailboxWasVisible = true;
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }, { server, hold, fail });
  await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
  // The first page on a fresh Vite instance also loads the desktop preview backend.
  // Start the interface assertions only once the app has asked which edition it is.
  try {
    await page.waitForFunction(() => window.__previewCalls?.includes('app_edition'), null, { timeout: 30_000 });
  } catch (error) {
    const body = await page.locator('body').innerText();
    throw new Error(`The preview did not reach the edition check. Page errors: ${errors.join(' | ')}. Screen: ${body.slice(0, 600)}`, { cause: error });
  }
  return { page, context };
}
const noAccountButton = (page) => page.getByRole('button', { name: 'Continue without an account', exact: true }).count();

async function expectMailClosed(page) {
  const observed = await page.evaluate(() => ({
    shell: window.mailboxWasVisible,
    mailCalls: window.__previewCalls.filter((name) => ['list_mail', 'read_mail', 'prefetch_mail', 'create_draft'].includes(name)),
  }));
  assert.deepEqual(observed, { shell: false, mailCalls: [] });
}

/** The card stands in the middle of the window, and one taller than the window starts at its top and scrolls. */
async function expectCentred(page) {
  const content = page.locator('[data-slot="app-shell-content"]');
  const card = page.locator('section[aria-labelledby="onboarding-title"]');
  const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
  for (const [width, height] of [[1600, 900], [1440, 900], [1000, 640]]) {
    await page.setViewportSize({ width, height });
    await expect(async () => {
      const [frame, box] = [middle(await content.boundingBox()), middle(await card.boundingBox())];
      assert.ok(frame.every((at, axis) => Math.abs(at - box[axis]) <= 2), `${width}x${height}: the frame is centred at ${frame}, the card at ${box}`);
    }).toPass({ timeout: 5000 });
  }
  await page.setViewportSize({ width: 1000, height: 260 });
  assert.equal(await content.evaluate((node) => node.scrollTop), 0);
  await expect(card.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  await card.getByRole('button').last().scrollIntoViewIfNeeded();
  await expect(card.getByRole('button').last()).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 900 });
}

try {
  {
    const { page, context } = await start({ edition: 'professional' }, { hold: 'server_status' });
    await page.waitForFunction(() => window.__previewCalls.includes('server_status'));
    await expect(page.getByRole('heading', { name: 'Opening your workspace' })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('preview-workspace-changed')));
    await page.keyboard.press('n');
    await expectMailClosed(page);
    await page.evaluate(() => window.releaseStartup());
    await expect(page.getByRole('heading', { name: 'Sign in to Qamille' })).toBeVisible();
    await expect(page.getByText('The server is ready.')).toBeVisible();
    await expectMailClosed(page);
    await expectCentred(page);
    await shoot(page, 'signin-choice');
    assert.equal(await noAccountButton(page), 0, 'no way past the screen without an account');
    assert.equal(await page.getByLabel('Server address').count(), 0, 'no address field in the Professional build');
    // «Cancel» in the form goes back to the screen, never into the app.
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('region', { name: 'Server connection' }).getByRole('button', { name: 'Cancel', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Sign in to Qamille' })).toBeVisible();
    assert.equal(await page.getByRole('button', { name: /^New message/ }).count(), 0, 'Cancel does not open the app');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await shoot(page, 'signin-consent');
    await page.getByRole('button', { name: 'I agree, continue', exact: true }).click();
    await shoot(page, 'signin-form');
    await page.getByLabel('Username or email').fill('mario');
    await page.getByLabel('Password', { exact: true }).fill('una password lunga');
    await page.getByRole('region', { name: 'Server connection' }).getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: /^New message/ }).waitFor();
    await page.locator('[data-slot="sidebar"]').getByRole('button', { name: /^Settings/ }).click();
    await page.locator('.settings-nav').getByRole('button', { name: 'Qamille account', exact: true }).click();
    await expect(page.getByText('User:')).toBeVisible();
    assert.equal(await page.getByText('https://qamille.example').count(), 0, 'the address is not shown');
    assert.equal(await page.getByRole('button', { name: 'Change server' }).count(), 0);
    await page.getByRole('button', { name: 'Sign out of this device', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Sign in to Qamille' })).toBeVisible();
    console.log('PASS signing in with an existing account; Cancel stays on the screen; signing out goes back to it');
    await context.close();
  }
  {
    const { page, context } = await start({ edition: 'professional', probe: 'unreachable' });
    await expect(page.getByText('The server does not answer.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    await shoot(page, 'signin-server-down');
    assert.equal(await noAccountButton(page), 0, 'no way past the screen with the server down');
    assert.equal(await page.getByRole('button', { name: /^New message/ }).count(), 0, 'the mail does not open without an account');
    console.log('PASS with the server down the screen stays, with «Retry»');
    await context.close();
  }
  {
    const { page, context } = await start({ edition: 'professional', connected: true });
    await page.getByRole('button', { name: /^New message/ }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Sign in to Qamille' }).count(), 0);
    console.log('PASS a start with a session goes straight to the mail');
    await context.close();
  }
  {
    const { page, context } = await start({});
    await page.getByRole('button', { name: /^New message/ }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Sign in to Qamille' }).count(), 0);
    console.log('PASS the self-hosted build has no sign-in screen');
    await context.close();
  }
  for (const [edition, fail] of [
    ['professional', 'app_edition'],
    ['professional', 'server_startup_check'],
    ['professional', 'server_status'],
    ['self-hosted', 'app_edition'],
    ['self-hosted', 'workspace_snapshot'],
  ]) {
    const { page, context } = await start({ edition }, { fail });
    await expect(page.getByRole('alert').filter({ hasText: 'Startup IPC interrupted' })).toBeVisible();
    await expectMailClosed(page);
    await page.evaluate((command) => { delete window.__previewCommandFail[command]; }, fail);
    await page.getByRole('button', { name: 'Try again' }).click();
    if (edition === 'professional') {
      await expect(page.getByRole('heading', { name: 'Sign in to Qamille' })).toBeVisible();
      await expectMailClosed(page);
    } else {
      await expect(page.getByRole('button', { name: /^New message/ })).toBeVisible();
    }
    console.log(`PASS ${edition} recovers after ${fail} is interrupted`);
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
