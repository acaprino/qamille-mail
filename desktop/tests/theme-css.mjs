// «Compatto» as Sigrid's parameters (src/theme/compatto.ts) and the stylesheet generated from them
// (src/theme/compatto.css, scripts/theme-css.mjs): Qamille hands Sigrid one colour, the accent, and the engine gives the
// grays, the sidebar, the surfaces and the corners; the density is Qamille's; and the committed file is what the script
// writes now. What the engine makes of the parameters is Sigrid's to check.
//   node --test tests/theme-css.mjs        (needs `npm run sigrid:sync`)
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { OUTPUT, RETIRED_NAMES, compattoCss, loadLook, loadParameters, loadSigrid } from '../scripts/theme-css.mjs';

const sigrid = await loadSigrid();
const parameters = await loadParameters();
const look = await loadLook();
const { COMPATTO_PICK, COMPATTO_SHELL, COMPATTO_TONE, QAMILLE_DENSITY } = parameters;
const COMPATTO = sigrid.colorTheme(COMPATTO_PICK);

test('Qamille uses its accent on the suite’s Sigrid surfaces', () => {
  assert.deepEqual(Object.keys(COMPATTO_PICK).sort(), ['accentAt', 'color', 'ground', 'id', 'label', 'spot']);
  assert.equal(COMPATTO_PICK.color, '#4f46e5');
  assert.equal(COMPATTO_PICK.accentAt, 'scheme');
  assert.equal(COMPATTO_PICK.ground, '#1a202c');
  assert.equal(COMPATTO_PICK.spot, null, 'no second loud colour: the accent is the only one');
});

test('the tone is «as designed» and the density is Sigrid’s compact under the app’s id: both are part of the parameters', () => {
  assert.deepEqual(COMPATTO_TONE, { intensity: 'theme', light: 'theme' });
  assert.equal(sigrid.densityWith('compact', QAMILLE_DENSITY).id, 'compatto');
});

test('compatto.css is what scripts/theme-css.mjs writes now', () => {
  const committed = readFileSync(OUTPUT, 'utf8');
  const fresh = compattoCss(sigrid, parameters, look);
  // When it is out of date the file the script writes now is left in QAMILLE_SHOTS_DIR (the «compatto-css» artifact of CI's desktop job), so it
  // is taken from the run and committed: the check stays red until then, and nothing is generated on the owner's computer.
  const shots = process.env.QAMILLE_SHOTS_DIR;
  if (committed !== fresh && shots) {
    mkdirSync(shots, { recursive: true });
    writeFileSync(path.join(shots, 'compatto.css'), fresh);
  }
  assert.equal(committed, fresh, 'compatto.css is out of date: take compatto.css from the «compatto-css» artifact (or run `npm run theme:css`) and read the diff');
});

test('compatto.css writes the colours for both schemes, the density and the corners, the same in both', () => {
  const css = readFileSync(OUTPUT, 'utf8');
  assert.match(css, /:root:not\(\[data-scheme\]\),\n:root\[data-scheme='light'\] \{/);
  assert.match(css, /:root\[data-scheme='dark'\] \{/);
  assert.match(css, /--density-control-md: 32px;/);
  // The corners are Sigrid's (the theme's shape): written once in each block, with one value.
  for (const name of ['sm', 'md', 'lg', 'xl']) {
    const values = [...css.matchAll(new RegExp(`^ {2}--radius-${name}: ([^;]+);`, 'gm'))].map((match) => match[1]);
    assert.equal(values.length, 2, `--radius-${name} is written in both blocks`);
    assert.equal(values[0], values[1], `--radius-${name} is the same in light and in dark`);
  }
  assert.doesNotMatch(css, /\bcursor:/);
});

test('none of the token names Qamille used before Sigrid is written any more', () => {
  const css = readFileSync(OUTPUT, 'utf8');
  const written = new Set([...css.matchAll(/^ {2}(--[\w-]+):/gm)].map((match) => match[1]));
  for (const name of RETIRED_NAMES) assert.ok(!written.has(name), `${name} is written by compatto.css: CSS reads Sigrid's names`);
  // And the ones it reads are there: the paper, the ink and the accent of both schemes.
  for (const name of ['--color-paper', '--color-raised', '--color-ink', '--color-line', '--color-primary', '--color-destructive']) {
    assert.ok(written.has(name), `${name} is not written`);
  }
});

test('the two windows carry the theme and density ids and the shape attributes the engine states', () => {
  // With what Qamille asks besides the colour (the corners, the key caps and the tabs of COMPATTO_SHELL).
  const tokens = sigrid.themeTokens({ ...COMPATTO, ...COMPATTO_SHELL }, 'light', null, COMPATTO_TONE);
  const expected = { 'data-theme': COMPATTO.id, 'data-density': sigrid.densityWith('compact', QAMILLE_DENSITY).id, ...tokens.attributes };
  for (const file of ['../index.html', '../reminder.html']) {
    const html = readFileSync(new URL(file, import.meta.url), 'utf8');
    const root = html.match(/<html[^>]*>/)?.[0] ?? '';
    for (const [name, value] of Object.entries(expected)) assert.ok(root.includes(` ${name}="${value}"`), `${file}: <html> lacks ${name}="${value}"`);
    assert.ok(!root.includes('data-scheme'), `${file}: data-scheme is written by theme-boot.js, not in the file`);
  }
});
