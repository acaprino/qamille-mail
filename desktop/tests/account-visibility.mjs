// Synthetic provider only. Keep the workspace refresh blocked until the committed mailbox is already visible.
import { chromium, expect } from '@playwright/test';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
try {
  for (const choice of [null, 'Annulla modifiche', 'Salva']) {
    const page = await browser.newPage({ locale: 'it-IT', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('qamille:ui-language', 'it'));
    await page.route(/\/src\/lib\/preview\.ts(?:\?|$)/, async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      const entry = 'export async function previewCommand(';
      expect(source).toContain(entry);
      await route.fulfill({ response, body: source.replace(entry, 'async function originalCommand(') + `
        let connected, gate;
        const first = { name: 'Anna', email: 'anna@example.invalid', color: [65, 106, 219], kind: 'Gmail' };
        export async function previewCommand(command, args) {
          if (command === 'connect_google') {
            const accounts = (await originalCommand('workspace_snapshot', {})).accounts;
            Object.assign(accounts[0], first);
            accounts.push({ ...accounts[0], id: 33, name: 'Alice', email: 'alice@example.invalid' });
            gate = new Promise(resolve => window.releaseSnapshot = resolve);
            connected = { accounts, settings_credential_receipt: 'synthetic-receipt' };
            return structuredClone(connected);
          }
          if (command === 'save_settings') {
            window.savedSettings = args.update.settings;
            await originalCommand(command, args);
            return connected.settings_credential_receipt;
          }
          const result = await originalCommand(command, args);
          if (command === 'workspace_snapshot') {
            Object.assign(result.accounts[0], first);
            if (connected) {
              await gate;
              result.accounts = connected.accounts;
              result.settings = { settings_credential_receipt: connected.settings_credential_receipt, ...result.settings };
              window.snapshotReturned = true;
            }
          }
          return result;
        }
      ` });
    });
    await page.goto(process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420');
    const button = (name) => page.getByRole('button', { name, exact: true });
    await page.getByRole('button', { name: /^Impostazioni/ }).first().click();
    const userName = page.getByRole('textbox', { name: 'Il tuo nome' });
    const originalName = await userName.inputValue();
    if (choice) await userName.fill('Nome da conservare');
    await button('Account').click();
    const accounts = page.getByRole('list', { name: 'Account configurati' });
    const avatar = (name) => accounts.locator('[data-slot=item-row]').filter({ hasText: name }).locator('[data-slot=avatar]');
    const color = (element) => element.evaluate((node) => getComputedStyle(node).backgroundColor);
    const firstColor = await color(avatar('anna@example.invalid'));
    await button('Aggiungi account').click();
    await page.getByRole('dialog', { name: 'Aggiungi un account' }).getByRole('button', { name: /^Google/ }).click();
    await expect(page.getByText('Account Google collegato', { exact: true }).first()).toBeVisible();
    await expect(accounts.getByText('alice@example.invalid')).toBeVisible({ timeout: 3000 });
    expect(await color(avatar('anna@example.invalid'))).toBe(firstColor);
    const secondColor = await color(avatar('alice@example.invalid'));
    expect(secondColor).not.toBe(firstColor);
    await page.getByRole('combobox', { name: 'Account', exact: true }).click();
    const option = page.getByRole('option', { name: /Alice/ });
    await expect(option).toBeVisible();
    expect(await color(option.locator('[data-slot=avatar]'))).toBe(secondColor);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.releaseSnapshot());
    await page.waitForFunction(() => window.snapshotReturned);
    await expect(avatar('alice@example.invalid')).toHaveCSS('background-color', secondColor);
    const dialog = page.getByRole('dialog', { name: 'Vuoi salvare le modifiche?' });
    if (choice) {
      await button('Generali').click();
      await expect(userName).toHaveValue('Nome da conservare');
      await button('Calendario').click();
      await expect(dialog.getByRole('button', { name: 'Continua a modificare' })).toBeFocused();
      for (const width of [1440, 480]) {
        await page.setViewportSize({ width, height: 800 });
        await expect.poll(() => dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
        for (const name of ['Annulla modifiche', 'Continua a modificare', 'Salva']) {
          await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
        }
      }
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(userName).toHaveValue('Nome da conservare');
      await button('Calendario').click();
      await dialog.getByRole('button', { name: choice, exact: true }).click();
    } else {
      // Nothing to save here: the button is not on the page.
      await expect(button('Salva modifiche')).toHaveCount(0);
      await expect(page.getByText('Modifiche non salvate', { exact: true })).toHaveCount(0);
      await button('Calendario').click();
    }
    await expect(page.getByRole('heading', { level: 1, name: 'Calendario' })).toHaveCount(1);
    await expect(dialog).toHaveCount(0);
    const saved = await page.evaluate(() => window.savedSettings);
    if (choice === 'Salva') {
      expect(saved.user_name).toBe('Nome da conservare');
      expect(saved.settings_credential_receipt).toBe('synthetic-receipt');
    } else expect(saved).toBeUndefined();
    await page.getByRole('button', { name: /^Impostazioni/ }).first().click();
    await expect(userName).toHaveValue(choice === 'Salva' ? 'Nome da conservare' : originalName);
    await button('Account').click();
    await expect(accounts.getByText('alice@example.invalid')).toBeVisible();
    await page.close();
  }
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}
