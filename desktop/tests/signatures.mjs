// Preview only. No account login, external messages or access to the user's mailbox.
import { chromium, expect } from '@playwright/test';

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
try {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(15000);
  await page.goto(process.env.QAMILLE_PREVIEW_URL);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const canReload = () => page.evaluate(async () => (await import('/src/lib/window-close.ts')).saveBeforeReload());
  const choose = async (label, name) => {
    await page.getByRole('combobox', { name: label, exact: true }).click();
    await page.getByRole('option').getByText(name, { exact: true }).click();
  };
  await expect(page.getByRole('button', { name: 'Account · All accounts', exact: true })).toContainText('2 mail accounts');
  await button('Settings').click();
  await button('Signatures and aliases').click();
  await button('New signature').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /Signature name/ }).fill('Studio test');
  await expect.poll(canReload).toBe(false);
  const visual = dialog.getByRole('textbox', { name: 'Signature text' });
  await dialog.getByRole('button', { name: 'Paste format' }).click();
  await page.getByRole('menuitemradio', { name: 'Clean format' }).click();
  await expect(visual).toBeFocused();
  await visual.evaluate((node) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'Studio');
    clipboardData.setData('text/html', '<strong style="color:red">Studio</strong>');
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(visual.locator('strong')).toHaveText('Studio');
  await dialog.getByText('HTML', { exact: true }).click();
  const source = dialog.locator('[data-slot="rich-text-editor-source"]');
  await expect(source).toHaveValue(/<strong>Studio<\/strong>/);
  await expect(source).not.toHaveValue(/color:/);
  // The logo copied from a draft that does not load its pictures yet.
  const box = await page.evaluate(async () => (await import('/src/lib/remote-images.ts')).boxFor('https://logo.invalid/studio.png'));
  await source.fill(`<p><strong>Studio test</strong><img src="${box}"></p><script>void 0</script>`);
  await dialog.getByText('Split', { exact: true }).click();
  await expect(visual.locator('strong')).toHaveText('Studio test');
  await button('Save signature').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(canReload).toBe(true);
  await button('Add alias').click();
  await dialog.getByRole('textbox', { name: /Alias address/ }).fill('alias@studio.test');
  await expect.poll(canReload).toBe(false);
  await dialog.getByRole('textbox', { name: /Sender name/ }).fill('Studio');
  await choose('Default signature', 'Studio test');
  await choose('Signature position', 'At the end of the conversation');
  await button('Save sender').click();
  await expect(page.getByText('alias@studio.test', { exact: true })).toBeVisible();
  const state = await page.evaluate(async () => (await import('/src/lib/api.ts')).call('workspace_snapshot'));
  const signature = state.signatures.find((s) => s.name === 'Studio test');
  expect(signature.body).not.toContain('<script');
  expect(signature.body).toContain('<strong>Studio test</strong>');
  expect(signature.body, 'the picture and not its box').toContain('src="https://logo.invalid/studio.png"');
  const sender = state.accounts[0].aliases.find((a) => a.email === 'alias@studio.test');
  expect(sender.signature_id).toBe(signature.id);
  expect(sender.signature_after_quote).toBe(true);
  await page.locator('[data-compose-main]').click();
  await choose('From', 'Studio <alias@studio.test>');
  await expect(page.getByRole('combobox', { name: 'Signature', exact: true })).toContainText('Studio test');
} finally {
  await browser.close();
}
