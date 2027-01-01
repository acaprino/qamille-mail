// The generated first paint and both windows must match the runtime Ashfall preset.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { OUTPUT, RETIRED_NAMES, compattoCss, loadLook, loadParameters, loadSigrid } from '../scripts/theme-css.mjs';

const sigrid = await loadSigrid();
const parameters = await loadParameters();
const look = await loadLook();
const { preset, pickOf } = parameters.createLookEngine(sigrid);

test('Ashfall provides the surfaces, typography and shape, with one ocean blue accent and distinct field edges', () => {
  assert.equal(preset.id, 'ashfall');
  assert.equal(preset.color, '#006c9c');
  assert.equal(preset.look.spot, null);
  assert.equal(preset.look.controls, 'strong');
  assert.equal(preset.density.id, 'compact');
  // The room around the panels follows the density.
  assert.deepEqual(Object.fromEntries(Object.entries(parameters.createLookEngine(sigrid).presets).map(([id, p]) => [id, p.look.room])), { compact: 'compact', normal: 'regular', large: 'airy' });
  assert.deepEqual(preset.look.surfaces, sigrid.ASHFALL_THEME.look.surfaces);
  assert.deepEqual(preset.look.radii, sigrid.ASHFALL_THEME.look.radii);
  assert.equal(preset.font, 'system');
  assert.equal(preset.iconPack, 'omakase');
});

test('every Qamille icon name resolves in the Omakase pack', async () => {
  const { ICON_MAP } = await import('../src/ui/icon-names.ts');
  const { OMAKASE_ICONS } = await import('../vendor/sigrid/dist/icons-omakase.js');
  for (const icon of Object.values(ICON_MAP)) assert.ok(Object.hasOwn(OMAKASE_ICONS.icons, icon), icon);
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
  const pick = pickOf(look.DEFAULT_LOOK, 'light');
  const tokens = sigrid.themeTokens(pick.theme, pick.scheme, null, pick.tone);
  const expected = {
    'data-theme': preset.id,
    'data-density': preset.density.id,
    'data-font': preset.font,
    'data-font-heading': preset.heading.font,
    ...tokens.attributes,
  };
  for (const file of ['../index.html', '../reminder.html']) {
    const html = readFileSync(new URL(file, import.meta.url), 'utf8');
    const root = html.match(/<html[^>]*>/)?.[0] ?? '';
    for (const [name, value] of Object.entries(expected)) assert.ok(root.includes(` ${name}="${value}"`), `${file}: <html> lacks ${name}="${value}"`);
    assert.ok(!root.includes('data-scheme'), `${file}: data-scheme is written by theme-boot.js, not in the file`);
  }
});

test('first paint ignores Compatto, mismatched and malformed caches, and restores the chosen Ashfall scheme', () => {
  const script = readFileSync(new URL('../public/theme-boot.js', import.meta.url), 'utf8');
  const saved = JSON.stringify({ accent: '#2f9e6e', tone: 'calm', density: 'large' });
  const cache = {
    theme: preset.id, look: saved, sizes: { '--density-control-md': '40px' },
    dark: { '--color-primary': '#123456', '--bad': 'url(bad)' },
    light: { '--color-primary': '#abcdef' },
  };
  function boot(paint, dark) {
    const props = {};
    const dataset = { theme: preset.id, density: 'compact', tone: 'balanced' };
    const storage = { 'qamille:look': saved, 'qamille:look-paint': paint };
    vm.runInNewContext(script, {
      document: { documentElement: { dataset, style: { setProperty: (key, value) => { props[key] = value; } } } },
      window: { matchMedia: () => ({ matches: dark }) },
      localStorage: { getItem: key => storage[key] ?? null },
    });
    return { dataset, props };
  }
  for (const bad of ['{', JSON.stringify({ dark: cache.dark }), JSON.stringify({ ...cache, theme: 'compatto' }), JSON.stringify({ ...cache, look: '{}' })]) {
    const result = boot(bad, true);
    assert.deepEqual(result.props, {});
    assert.equal(result.dataset.density, 'compact');
  }
  for (const dark of [true, false]) {
    const result = boot(JSON.stringify(cache), dark);
    assert.deepEqual(result.props, { '--color-primary': dark ? '#123456' : '#abcdef', '--density-control-md': '40px' });
    assert.equal(result.dataset.tone, 'calm');
    assert.equal(result.dataset.density, 'large');
    assert.equal(result.dataset.room, 'airy');
  }
});
