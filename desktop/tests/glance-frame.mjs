// The restyled frame (spec 2026-11-07 §4.1): one ground, one white sheet, IBM Plex Sans for
// everything scanned and for titles (spec 2026-11-08 §3), one blue, no resting shadows. Synthetic data only.
import { chromium, expect } from '@playwright/test';
import assert from './support/soft-assert.mjs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const port = 28171;
const url = `http://127.0.0.1:${port}`;
const root = path.resolve(import.meta.dirname, '..');
// `#rrggbb` as getComputedStyle writes the colour, and its relative luminance.
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgb = (hex) => `rgb(${channels(hex).join(', ')})`;
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// The window colour before the page paints is the theme's --color-paper (docs/aspetto-nativo.md rule 6): tests/native-feel.mjs
// keeps tauri.conf.json and DARK_GROUND equal to compatto.css. The value itself is Sigrid's engine's.

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: root, windowsHide: true, stdio: 'pipe',
});
let output = '';
server.stdout.on('data', data => output += data);
server.stderr.on('data', data => output += data);
let browser;
try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode != null) throw new Error(output);
    try { if ((await fetch(url)).ok) break; } catch {}
    if (i === 59) throw new Error(`Preview did not start: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
  const errors = [];

  for (const [width, height] of [[1440, 900], [1200, 800], [1100, 720], [1000, 640]]) {
    const page = await browser.newPage({ locale: 'en-US', viewport: { width, height } });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await expect(page.locator('.mail-row').first()).toBeVisible();
    // The first message opens by itself: the reading pane is on screen.
    await expect(page.locator('.message-title [data-slot=heading]')).toBeVisible();
    await expect(page.locator('.add-sender')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const at = `${width}x${height}`;

    const frame = await page.evaluate(() => {
      const style = (selector) => getComputedStyle(document.querySelector(selector));
      const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const hidden = (selector) => [...document.querySelectorAll(selector)].map(el => getComputedStyle(el).display);
      return {
        bodyFont: style('body').fontFamily,
        titleFont: style('.list-heading h1').fontFamily,
        plexLoaded: [...document.fonts].some((face) => face.family.replace(/"/g, '') === 'IBM Plex Sans' && face.status === 'loaded'),
        sheetRadius: style('.workspace-content').borderTopLeftRadius,
        sheetBorder: style('.workspace-content').borderTopWidth,
        sheetRight: window.innerWidth - document.querySelector('.workspace-content').getBoundingClientRect().right,
        sheetBottom: window.innerHeight - document.querySelector('.workspace-content').getBoundingClientRect().bottom,
        radiusToken: token('--radius-sheet'),
        ground: token('--color-paper'),
        groundPaint: style('.app-shell').backgroundColor,
        sidebarEdge: style('[data-slot="sidebar"]').borderRightWidth,
        shadows: [...document.querySelectorAll('.primary, .compose-main, .brand-mark')].map(el => getComputedStyle(el).boxShadow),
        composeHint: hidden('.compose-main kbd'),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    });
    assert.match(frame.bodyFont, /^"?Segoe UI Variable Text"?/, `${at}: body is set in IBM Plex Sans (${frame.bodyFont})`);
    assert.match(frame.titleFont, /^"?Segoe UI Variable Text"?/, `${at}: the list title is set in IBM Plex Sans (${frame.titleFont})`);
    assert.ok(frame.plexLoaded, `${at}: the face is served by the app`);
    assert.equal(frame.radiusToken, '14px');
    assert.equal(frame.sheetRadius, '0px', `${at}: the sheet is full bleed, without rounded corners`);
    assert.equal(frame.sheetBorder, '1px', `${at}: the sheet keeps only its top hairline`);
    assert.equal(Math.round(frame.sheetRight), 0, `${at}: the sheet reaches the right edge`);
    assert.equal(Math.round(frame.sheetBottom), 0, `${at}: the sheet reaches the bottom edge`);
    // The ground is Sigrid's paper (its value is the engine's); that the shell is painted with it is Qamille's.
    assert.match(frame.ground, /^#[0-9a-f]{6}$/);
    assert.equal(frame.groundPaint, rgb(frame.ground), `${at}: the shell is painted with the ground`);
    assert.equal(frame.sidebarEdge, '1px', `${at}: the sidebar has its line against the work`);
    assert.ok(frame.shadows.length > 0 && frame.shadows.every(s => s === 'none'), `${at}: no resting shadow on blue buttons: ${frame.shadows}`);
    // Reply shows its key beside its word, as every button with a word of Sigrid's toolbar does.
    assert.ok(width < 1000 || frame.composeHint.every(d => d !== 'none'), `${at}: New message shows its N (Compatto sidebar)`);
    assert.ok(frame.scrollWidth <= frame.innerWidth, `${at}: the page does not scroll sideways (${frame.scrollWidth} > ${frame.innerWidth})`);
    console.log(`PASS Frame, type and tokens at ${at}`);

    // The reading pane (§4.5): one title, an amber priority tag before the path, one blue action.
    // Pins are the first group of the inbox, so the message open at the start is the pinned one: this reads the
    // priority one, which the amber tag and the summary are about.
    await page.locator(".mail-row[data-section='priority'] [data-slot=item-row-button]").first().click();
    const color = (name) => page.evaluate((value) => {
      const probe = document.createElement('i');
      probe.style.color = `var(${value})`;
      document.body.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
    }, name);
    const reading = await page.evaluate(() => {
      const style = (selector) => getComputedStyle(document.querySelector(selector));
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const path = document.querySelector('.message-location > span:not([data-slot=badge])');
      return {
        titleFont: style('.message-title [data-slot=heading]').fontFamily,
        titleSize: style('.message-title [data-slot=heading]').fontSize,
        label: document.querySelector('.message-location [data-slot=badge]').getAttribute('data-tone'),
        labelBackground: style('.message-location [data-slot=badge]').backgroundColor,
        labelLeft: box('.message-location [data-slot=badge]').left,
        pathLeft: path.getBoundingClientRect().left,
        doneBackground: style('.reader-toolbar button[aria-label="Done"]').backgroundColor,
        doneRight: box('.reader-toolbar button[aria-label="Done"]').right,
        readerRight: box('.reader').right,
        addOpacity: style('.add-sender').opacity,
        addVisibility: style('.add-sender').visibility,
        bodySize: parseFloat(style('.message-body').fontSize),
        bodyLine: parseFloat(style('.message-body').lineHeight),
        bodyMax: parseFloat(style('.message-body').maxWidth),
        bodyWidth: box('.message-body').width,
      };
    });
    assert.match(reading.titleFont, /^"?Segoe UI Variable Text"?/, `${at}: the message title uses the system font`);
    // Compatto: the subject is 20px at every width (spec 2026-11-08 section 6).
    assert.equal(reading.titleSize, '20px', `${at}: the title size`);
    assert.equal(reading.label, 'warning', `${at}: the sample message is a priority one`);
    assert.equal(reading.labelBackground, await color('--priority-bg'), `${at}: the priority tag is amber`);
    assert.ok(reading.labelLeft > reading.pathLeft, `${at}: the tag follows the path (${reading.labelLeft} > ${reading.pathLeft})`);
    // Done is an icon button now: no fill at rest, no outline (the one blue thing stays Reply).
    assert.equal(reading.doneBackground, 'rgba(0, 0, 0, 0)', `${at}: Done has no fill`);
    assert.ok(reading.doneRight <= reading.readerRight, `${at}: Done stays inside the reading pane (${reading.doneRight} <= ${reading.readerRight})`);
    assert.equal(reading.addOpacity, '1');
    assert.equal(reading.addVisibility, 'visible', `${at}: "Add to contacts" is there without hovering`);
    assert.equal(reading.bodySize, 14, `${at}: the text is 14px`);
    assert.ok(Math.abs(reading.bodyLine / reading.bodySize - 1.6) < 0.01, `${at}: the line height is 1.6`);
    assert.equal(reading.bodyMax, 760, `${at}: the text is at most 760px wide`);
    assert.ok(reading.bodyWidth <= 760 + 1, `${at}: and is laid out that way`);

    // The summary sits close to the title and reads at 14px.
    await page.locator('.ai-summary > button').click();
    await expect(page.locator('.ai-summary p')).toBeVisible();
    assert.equal(await page.locator('.ai-summary p').evaluate((el) => getComputedStyle(el).fontSize), '14px', `${at}: the summary is 14px`);
    console.log(`PASS Reading pane at ${at}`);
    await page.close();
  }

  // Dark: the ground is dark and shared by the sidebar and the top bar.
  const dark = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  dark.on('pageerror', error => errors.push(error.message));
  await dark.addInitScript(() => localStorage.setItem('qamille:appearance', 'dark'));
  await dark.goto(url);
  await expect(dark.locator('.mail-row').first()).toBeVisible();
  const tokens = await dark.evaluate(() => {
    const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return { ground: token('--color-paper'), sidebar: token('--color-sidebar-paper'), surface: token('--color-raised'), wash: token('--priority-wash'), paint: getComputedStyle(document.querySelector('.app-shell')).backgroundColor };
  });
  // The sidebar's own paper is Sigrid's (a dark column of its own): it is a colour, not a number this test owns.
  // So is the wash of a priority row: a mix of Sigrid's warning and its sheet (theme/look.ts), not a hex of Qamille's.
  const { sidebar, wash, ...rest } = tokens;
  assert.match(sidebar, /^#[0-9a-f]{6}$/);
  assert.match(wash, /^#[0-9a-f]{6}$/);
  // So are the ground and the sheet: Qamille paints the shell with the ground, and both are dark.
  assert.match(rest.ground, /^#[0-9a-f]{6}$/);
  assert.match(rest.surface, /^#[0-9a-f]{6}$/);
  assert.equal(rest.paint, rgb(rest.ground), 'the dark shell is painted with the dark ground');
  assert.ok(luminance(rest.ground) < 0.1 && luminance(rest.surface) < 0.1, `the ground and the sheet are dark (${rest.ground}, ${rest.surface})`);
  console.log('PASS Dark ground, sheet and priority wash');
  await dark.close();

  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
