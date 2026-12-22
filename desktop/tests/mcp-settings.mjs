// Mount the real settings panel with synthetic IPC; never changes assistant or account files.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const base = process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:5187';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const context = await browser.newContext({ locale: 'en-US' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.addInitScript(() => {
  window.isTauri = true;
  window.settingsCalls = [];
  window.settingsNotices = [];
  let workerRunning = false;
  let failLoad = window.location.search.includes('failure');
  const limited = { access: 'ReadOnly', account_ids: [], calendar_ids: [], ai_execute: false, permanent_delete: false };
  const broad = { ...limited, access: 'Send', account_ids: null, calendar_ids: null };
  let config = { profiles: { default: window.location.search.includes('switch') ? broad : limited, limited }, worker_autostart: false };
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args = {}) {
      window.settingsCalls.push({ command, args: structuredClone(args) });
      if (command === 'mcp_configuration') {
        if (failLoad) { failLoad = false; throw new Error('Synthetic permissions unavailable'); }
        return { config: structuredClone(config), worker_running: workerRunning, client_config: {} };
      }
      if (command === 'start_mcp_worker') {
        // The process takes its lock after the command has answered; one that closes at once never does.
        if (!window.location.search.includes('dies')) setTimeout(() => (workerRunning = true), 400);
        return null;
      }
      if (command === 'assistant_installation_status') return { targets: [
        { id: 'codex', name: 'Codex', mode: 'direct', detected: true, installed: true, prepared: true, requires_import: false, supports_mcp: true, supports_skill: true },
        { id: 'chatgpt', name: 'ChatGPT Work', mode: 'package', detected: true, installed: false, prepared: true, requires_import: true, supports_mcp: true, supports_skill: true },
      ], executable_path: 'C:\\Synthetic\\Qamille.exe' };
      if (command === 'save_mcp_configuration') { config = structuredClone(args.config); return null; }
      throw new Error(`Unexpected command: ${command}`);
    },
  };
});
await page.route('**/__mcp-settings-test*', route => route.fulfill({
  contentType: 'text/html',
  body: '<!doctype html><html><head><link rel="stylesheet" href="/src/styles.css"></head><body><main id="fixture"></main><script type="module">const { mount } = await import("/tests/support/react-mount.js"); const { default: Component } = await import("/src/components/McpSettings.tsx"); mount(Component, { target: document.querySelector("#fixture"), props: { workspace: {settings:{mcp_access:"Send"},accounts:[{id:1,email:"synthetic@example.test"}]}, notify: (message,error)=>window.settingsNotices.push({message,error}), onDraft: draft=>{window.settingsDraft=draft} } });</script></body></html>',
}));

// The Ark Select and Switch hide their native input: read the state by role, click the visible track of the row Sigrid's
// FieldRow lays out with the name.
const permission = () => page.getByRole('combobox', { name: 'Profile permission', exact: true });
const option = name => page.getByRole('switch', { name, exact: true });
const flip = name => page.locator('[data-slot="field-row"]', { has: page.getByText(name, { exact: true }) }).locator('[data-scope="switch"][data-part="control"]').click();
// An assistant's row in the list of the installers, and the label of its state.
const assistant = name => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
const save = () => page.getByRole('button', { name: 'Save assistant permissions', exact: true });
const savedProfile = name => page.evaluate(profileName => window.settingsCalls.filter(call => call.command === 'save_mcp_configuration').at(-1)?.args.config.profiles[profileName], name);
try {
  await page.goto(`${base}/__mcp-settings-test?case=default`);
  await expect(save()).toBeEnabled();
  await expect(permission()).toContainText('Read only');
  await expect(option('All accounts')).not.toBeChecked();
  await expect(option('All calendars')).not.toBeChecked();
  await save().click();
  assert.deepEqual(await savedProfile('default'), { access: 'ReadOnly', account_ids: [], calendar_ids: [], ai_execute: false, permanent_delete: false });
  console.log('PASS saved default profile loads and preserves deny-all account/calendar permissions');

  await page.goto(`${base}/__mcp-settings-test?case=switch`);
  await expect(save()).toBeEnabled();
  await flip('All accounts');
  await expect(page.getByRole('textbox', { name: 'Assistant profile', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Start background worker' })).toBeDisabled();
  await expect(assistant('Codex')).toHaveCount(0);
  assert.equal(await page.evaluate(() => !!window.settingsDraft), true, 'the settings know of the unsaved permissions');
  await page.getByRole('button', { name: 'Discard permission changes' }).click();
  await expect.poll(() => page.evaluate(() => window.settingsDraft)).toBeNull();
  await expect(option('All accounts')).toBeChecked();
  await expect(page.getByRole('button', { name: 'Start background worker' })).toBeEnabled();
  await page.getByRole('textbox', { name: 'Assistant profile', exact: true }).fill('limited');
  await expect(permission()).toContainText('Read only');
  await flip('Allow AI processing of messages and meetings');
  await expect(assistant('Codex')).toHaveCount(0);
  await save().click();
  await expect(assistant('Codex')).toBeVisible();
  assert.deepEqual(await savedProfile('limited'), { access: 'ReadOnly', account_ids: [], calendar_ids: [], ai_execute: true, permanent_delete: false });
  console.log('PASS switching from Send/all to a limited profile cannot retain the previous grants');

  const allowedCalendars = page.getByRole('textbox', { name: 'Allowed calendars', exact: true });
  await allowedCalendars.fill('local\nprimary');
  await save().click();
  assert.deepEqual((await savedProfile('limited')).calendar_ids, ['local', 'primary']);
  await flip('All calendars');
  await expect(option('All calendars')).toBeChecked();
  await save().click();
  assert.equal((await savedProfile('limited')).calendar_ids, null);
  await flip('All calendars');
  await expect(option('All calendars')).not.toBeChecked();
  await allowedCalendars.fill('');
  await save().click();
  assert.deepEqual((await savedProfile('limited')).calendar_ids, []);
  console.log('PASS calendar scopes distinguish selected calendars, all calendars, and no calendars');

  await expect(assistant('Codex').locator('[data-slot="badge"]')).toHaveText('Configured');
  await expect(assistant('ChatGPT Work').locator('[data-slot="badge"]')).toHaveText('Ready to import');
  console.log('PASS direct installation and packages awaiting import have distinct status labels');

  for (const [query, state, notice] of [
    ['starts', 'Background worker running', { message: 'Background worker started' }],
    ['dies', 'Background worker stopped', { message: 'The background worker closed right after its start.', error: true }],
  ]) {
    await page.goto(`${base}/__mcp-settings-test?case=${query}`);
    await page.getByRole('button', { name: 'Start background worker' }).click();
    await expect.poll(() => page.evaluate(() => window.settingsNotices), { timeout: 10000 }).toEqual([notice]);
    await expect(page.getByText(state, { exact: true })).toBeVisible();
  }
  console.log('PASS the background worker is said to run only when the program reports it');

  await page.goto(`${base}/__mcp-settings-test?case=failure`);
  await expect(page.locator('[role="alert"], [data-scope="toast"][data-part="root"]').filter({ hasText: 'Synthetic permissions unavailable' }).first()).toBeVisible();
  await expect(save()).toHaveCount(0);
  assert.equal(await page.evaluate(() => window.settingsCalls.some(call => call.command === 'save_mcp_configuration')), false);
  await page.getByRole('button', { name: 'Reload permissions', exact: true }).click();
  await expect(save()).toBeEnabled();
  await save().click();
  assert.deepEqual((await savedProfile('default')).calendar_ids, []);
  assert.deepEqual(errors, []);
  console.log('PASS failed configuration load blocks saving and can be retried without widening grants');
} finally { await browser.close(); }
