// The same preparation and settling policy for capture and for the printed Playwright recipe.
export const NOW = '2026-11-03T09:30:00+01:00';
export const DEFAULT_URL = 'http://127.0.0.1:1420';
export const options = (flow) => ({
  viewport: flow.viewport ?? { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  locale: flow.locale ?? 'it-IT',
  timezoneId: 'Europe/Rome',
  colorScheme: flow.dark ? 'dark' : 'light',
  reducedMotion: 'reduce',
});

export async function prepare(page, url, start, init, initArg, ready) {
  page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date(start) });
  if (init) await page.addInitScript(init, initArg);
  const response = await page.goto(url);
  if (!response?.ok()) throw new Error('Preview HTTP ' + response?.status());
  if (ready) {
    await page.locator('.app-shell').waitFor({ timeout: 20000 });
    await page.locator('.message-title').filter({ hasText: 'Q4 proposal' }).waitFor({ timeout: 20000 });
  }
  await page.waitForFunction(() => Array.isArray(window.__previewCalls));
}

export async function finish(page, keepPointer, settle) {
  if (!keepPointer) await page.mouse.move(0, 0);
  if (settle) await page.waitForTimeout(settle);
}

export const slug = (index, step) => `${String(index + 1).padStart(2, '0')}-${step.shot}.png`;
