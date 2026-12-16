// Opens Qamille's browser preview (sample data only) for the flows of docs/ux-flows and runs their steps.
// The preview must be running: see ../riprodurre.md.
import { createRequire } from 'node:module';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
const desktop = path.resolve(root, '../../desktop');
// Playwright is a dev dependency of desktop/: this folder has no package of its own.
const { chromium } = createRequire(path.join(desktop, 'package.json'))('@playwright/test');

export const PREVIEW_URL = process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:1420';
// The sample mail is dated 2 November 2026: the flows run on the morning after, so dates read the same every run.
export const NOW = '2026-11-03T09:30:00+01:00';
export const VIEWPORT = { width: 1280, height: 800 };

export async function launch() {
  // QAMILLE_BROWSER: the path of a Chromium to use; otherwise Edge on Windows (as the tests of desktop/tests), Playwright's own elsewhere.
  const executablePath = process.env.QAMILLE_BROWSER || undefined;
  const channel = !executablePath && process.platform === 'win32' ? 'msedge' : undefined;
  return chromium.launch({ executablePath, channel, args: ['--force-prefers-reduced-motion'] });
}

/**
 * A fresh preview: a new browser context, so the sample data start untouched.
 * `flow.viewport`, `flow.dark`, `flow.locale` and `flow.init` (a function run in the page before the app, with
 * `flow.initArg`: the place of the preview's test hooks, such as `window.__previewServer`) change the start.
 */
export async function open(browser, flow = {}) {
  const context = await browser.newContext({
    viewport: flow.viewport ?? VIEWPORT,
    locale: flow.locale ?? 'it-IT',
    timezoneId: 'Europe/Rome',
    colorScheme: flow.dark ? 'dark' : 'light',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date(NOW) });
  if (flow.init) await page.addInitScript(flow.init, flow.initArg);
  await page.goto(PREVIEW_URL);
  if (flow.ready !== false) await page.locator('.app-shell').waitFor({ timeout: 20000 });
  return { context, page };
}

/** The backend commands the preview has answered so far (`window.__previewCalls`, lib/preview.ts). */
export const calls = (page) => page.evaluate(() => [...(window.__previewCalls ?? [])]).catch(() => []);
