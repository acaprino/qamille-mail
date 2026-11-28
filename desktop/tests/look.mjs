// The look the person chooses (src/theme/look.ts): a saved value is read safely, the default is Qamille as it is
// designed, and every look the settings offer (each accent of Sigrid's swatches, with either sidebar, in each tone and
// scheme) keeps its text readable, Qamille's own mixes of the engine's colours included.
//   node --test tests/look.mjs        (needs `npm run sigrid:sync`)
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLook, loadParameters, loadSigrid } from '../scripts/theme-css.mjs';

const sigrid = await loadSigrid();
const { COMPATTO_PICK, COMPATTO_TONE } = await loadParameters();
const look = await loadLook();
const parts = { colorTheme: sigrid.colorTheme, pick: COMPATTO_PICK, tone: COMPATTO_TONE };

test('a saved look keeps only what is valid', () => {
  assert.deepEqual(look.readLook(null), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook(''), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook('{not json'), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook('{"accent":"red","sidebar":"pink","tone":7,"density":"huge"}'), look.DEFAULT_LOOK);
  assert.deepEqual(look.readLook('{"accent":"#2F9E6E","sidebar":"dark","tone":"calm","density":"large"}'), { accent: '#2f9e6e', sidebar: 'dark', tone: 'calm', density: 'large' });
  // A CSS value never passes for a colour: what is kept goes on the root as a variable.
  assert.equal(look.readLook({ accent: '#fff;background:url(x)' }).accent, null);
});

test('the default look is Sigrid’s colour theme of Qamille’s accent, as designed', () => {
  const pick = look.lookPick(look.DEFAULT_LOOK, 'light', parts);
  assert.deepEqual(pick.theme, sigrid.colorTheme(COMPATTO_PICK));
  assert.deepEqual(pick.tone, COMPATTO_TONE);
  assert.equal(look.DEFAULT_LOOK.sidebar, 'light');
  assert.equal(look.DEFAULT_LOOK.density, 'compact');
});

test('an accent is the colour of Sigrid’s colour theme, a dark sidebar its dark column', () => {
  const own = look.lookPick({ ...look.DEFAULT_LOOK, accent: '#2f9e6e' }, 'light', parts);
  assert.deepEqual(own.theme, sigrid.colorTheme({ ...COMPATTO_PICK, color: '#2f9e6e' }));
  const light = sigrid.themeVariables(look.lookPick(look.DEFAULT_LOOK, 'light', parts));
  assert.ok(sigrid.luminance(light['--color-sidebar-paper']) > 0.5, 'Qamille’s own sidebar is a light lane');
  const dark = look.lookPick({ ...look.DEFAULT_LOOK, sidebar: 'dark' }, 'light', parts);
  assert.equal(dark.theme.sidebar, 'scura');
  assert.ok(sigrid.luminance(sigrid.themeVariables(dark)['--color-sidebar-paper']) < 0.1, 'the dark column is dark in the light scheme');
});

test('Qamille’s own colours are all there, and each is a colour', () => {
  const variables = look.lookVariables(look.lookPick(look.DEFAULT_LOOK, 'dark', parts), sigrid);
  for (const name of ['--hover', '--accent-on-selected', '--summary-bg', '--summary-border', '--badge', '--label-bg', '--label-text', '--priority-text', '--priority-mark', '--priority-bg', '--priority-wash', '--danger-border', '--label-1', '--label-5']) {
    assert.match(variables[name] ?? '', /^#[0-9a-f]{6}$/, name);
  }
});

// Text pairs at 4.5:1; [foreground, background].
const TEXT = [
  ['--color-ink', '--color-raised'],
  ['--color-ink-mute', '--color-raised'],
  ['--color-ink', '--hover'],
  ['--color-ink-mute', '--hover'],
  ['--color-accent', '--color-raised'],
  ['--color-accent', '--summary-bg'],
  ['--color-ink', '--summary-bg'],
  ['--accent-on-selected', '--badge'],
  ['--accent-on-selected', '--color-selected'],
  ['--color-primary-foreground', '--color-primary'],
  ['--label-text', '--label-bg'],
  ['--priority-text', '--priority-bg'],
  ['--priority-text', '--priority-wash'],
  ['--color-sidebar-ink', '--color-sidebar-paper'],
  ['--color-sidebar-mute', '--color-sidebar-paper'],
  ['--color-sidebar-selected-ink', '--color-sidebar-selected'],
];

test('every look the settings offer keeps its text at 4.5:1, in light and in dark', () => {
  const problems = [];
  let looks = 0;
  for (const accent of [null, ...sigrid.COLORS]) {
    for (const sidebar of look.LOOK_SIDEBARS) {
      for (const tone of look.LOOK_TONES) {
        for (const scheme of ['light', 'dark']) {
          looks += 1;
          const variables = look.lookVariables(look.lookPick({ accent, sidebar, tone, density: 'compact' }, scheme, parts), sigrid);
          for (const [fg, bg] of TEXT) {
            const ratio = sigrid.contrast(variables[fg], variables[bg]);
            if (ratio < 4.5) problems.push(`${accent ?? 'indigo'} ${sidebar} ${tone} ${scheme}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
          }
        }
      }
    }
  }
  assert.deepEqual(problems, [], `${problems.length} pairs below 4.5:1 over ${looks} looks`);
});

test('in Qamille’s own look the accent on the selection is the accent itself', () => {
  for (const scheme of ['light', 'dark']) {
    const variables = look.lookVariables(look.lookPick(look.DEFAULT_LOOK, scheme, parts), sigrid);
    assert.equal(variables['--accent-on-selected'], variables['--color-accent'], scheme);
  }
});
