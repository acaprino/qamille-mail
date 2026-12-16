// Opens Qamille's browser preview (sample data only) for the flows of docs/ux-flows and runs their steps.
// The preview must be running: see ../riprodurre.md.
import { createRequire } from 'node:module';
import path from 'node:path';
import { DEFAULT_URL, NOW, options, prepare } from './recipe.mjs';

export const root = path.resolve(import.meta.dirname, '..');
const desktop = path.resolve(root, '../../desktop');
// Playwright is a dev dependency of desktop/: this folder has no package of its own.
const { chromium } = createRequire(path.join(desktop, 'package.json'))('@playwright/test');

export const PREVIEW_URL = process.env.QAMILLE_PREVIEW_URL || DEFAULT_URL;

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
export async function open(browser, flow, errors) {
  const context = await browser.newContext(options(flow));
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await prepare(page, PREVIEW_URL, NOW, flow.init, flow.initArg, flow.ready !== false);
    return { context, page };
  } catch (error) {
    await context.close();
    throw error;
  }
}

// The preview logs attempts before delay or rejection, including background requests.
export const calls = (page) => page.evaluate(() => [...window.__previewCalls]);
