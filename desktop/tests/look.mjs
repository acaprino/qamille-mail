// The look the person chooses (src/theme/look.ts): a saved value is read safely, the default is Qamille as it is
// designed, and every look the settings offer (each accent of Sigrid's swatches, in each tone and scheme) keeps readable the text on Qamille's own mixes of the engine's colours.
//   node --test tests/look.mjs        (needs `npm run sigrid:sync`)
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLook, loadParameters, loadSigrid } from '../scripts/theme-css.mjs';

const sigrid = await loadSigrid();
const { createLookEngine } = await loadParameters();
const { preset, pickOf } = createLookEngine(sigrid);
const look = await loadLook();

test('a saved look keeps only what is valid', () => {
  assert.deepEqual(look.readLook(null), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook(''), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook('{not json'), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook('{"accent":"red","sidebar":"dark","tone":7,"density":"huge"}'), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook('{"accent":"#2F9E6E","tone":"calm","density":"large"}'), { accent: '#2f9e6e', tone: 'calm', density: 'large' });
  // A CSS value never passes for a colour: what is kept goes on the root as a variable.
  assert.equal(look.readLook({ accent: '#fff;background:url(x)' }).accent, null);
});

test('the default look is compact Ashfall with Qamille’s ocean blue', () => {
  const pick = pickOf(look.DEFAULT_LOOK, 'light');
  assert.deepEqual(pick.theme, sigrid.themeSpec(preset));
  assert.equal(preset.density.id, look.DEFAULT_LOOK.density);
  assert.equal(preset.tone, look.DEFAULT_LOOK.tone);
  assert.deepEqual(pick.tone, sigrid.presetTone('balanced'));
});

test('custom accents preserve Ashfall surfaces and the three tones match Sigrid’s previews', () => {
  for (const scheme of ['light', 'dark']) {
    const base = sigrid.themeVariables(pickOf(look.DEFAULT_LOOK, scheme));
    for (const tone of look.LOOK_TONES) {
      const own = pickOf({ ...look.DEFAULT_LOOK, accent: '#2f9e6e', tone }, scheme);
      assert.equal(sigrid.tonePresetOf(own.tone), tone);
      const colors = sigrid.themeVariables(own);
      assert.notEqual(colors['--color-primary'], base['--color-primary']);
      for (const key of ['--color-sidebar-paper', '--color-paper', '--color-raised']) assert.equal(colors[key], base[key]);
    }
  }
});

test('Qamille’s own colours are all there, and each is a colour', () => {
  const variables = look.lookVariables(pickOf(look.DEFAULT_LOOK, 'dark'), sigrid);
  for (const name of ['--hover', '--accent-on-selected', '--summary-bg', '--summary-border', '--badge', '--label-bg', '--label-text', '--priority-text', '--priority-mark', '--priority-bg', '--priority-wash', '--danger-border', '--label-1', '--label-5']) {
    assert.match(variables[name] ?? '', /^#[0-9a-f]{6}$/, name);
  }
});

// Text pairs at 4.5:1; [foreground, background]. Each has a colour of Qamille's own (theme/look.ts mixes it from the
// engine's): a pair of two of Sigrid's colours (its ink on its sheet, its primary's text, its sidebar) is the engine's,
// which proves the contrasts of a theme made from one colour itself.
const TEXT = [
  ['--color-ink', '--hover'],
  ['--color-ink-mute', '--hover'],
  ['--color-accent', '--summary-bg'],
  ['--color-ink', '--summary-bg'],
  ['--accent-on-selected', '--badge'],
  ['--accent-on-selected', '--color-selected'],
  ['--label-text', '--label-bg'],
  ['--priority-text', '--priority-bg'],
  ['--priority-text', '--priority-wash'],
];

test('every look the settings offer keeps its text at 4.5:1, in light and in dark', () => {
  const problems = [];
  let looks = 0;
  for (const accent of [null, ...sigrid.COLORS]) {
    for (const tone of look.LOOK_TONES) {
      for (const scheme of ['light', 'dark']) {
        looks += 1;
        const variables = look.lookVariables(pickOf({ accent, tone, density: 'compact' }, scheme), sigrid);
        for (const edge of ['--color-input', '--color-control-edge']) {
          assert.ok(sigrid.contrast(variables[edge], variables['--color-raised']) >= 3, [accent, tone, scheme, edge].join(' '));
        }
        for (const [fg, bg] of TEXT) {
          const ratio = sigrid.contrast(variables[fg], variables[bg]);
          if (ratio < 4.5) problems.push(`${accent ?? 'ocean blue'} ${tone} ${scheme}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
        }
      }
    }
  }
  assert.deepEqual(problems, [], `${problems.length} pairs below 4.5:1 over ${looks} looks`);
});

test('in Qamille’s own look the accent on the selection is the accent itself', () => {
  for (const scheme of ['light', 'dark']) {
    const variables = look.lookVariables(pickOf(look.DEFAULT_LOOK, scheme), sigrid);
    assert.equal(variables['--accent-on-selected'], variables['--color-accent'], scheme);
  }
});
