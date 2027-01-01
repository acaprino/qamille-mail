// Match the clock and starting inbox of docs/ux-flows/agente/recipe.mjs.
export async function openSample(page, Stop) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.install({ time: new Date('2026-11-03T09:30:00+01:00') });
  const response = await page.goto('/');
  if (!response?.ok() || new URL(page.url()).origin !== 'https://auat.invalid') {
    throw new Stop('BLOCKED_SAMPLE_UNAVAILABLE');
  }
  await page.locator('.app-shell').waitFor();
  await page.waitForFunction(() => Array.isArray(window.__previewCalls) && !window.__TAURI_INTERNALS__);
  await page.locator('.message-title').filter({ hasText: 'Q4 proposal' }).first().waitFor();
}

export const row = (page, subject) => page.locator('.mail-row', { hasText: subject }).locator('[data-slot=item-row-button]');
