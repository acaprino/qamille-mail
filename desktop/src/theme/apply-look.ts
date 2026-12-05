// Puts a look on a window: Sigrid's engine computes the theme of the pick (`applyTheme`), Qamille's few colours follow
// as mixes of it, and the density is Sigrid's (`applyDensity`). The stylesheet already paints the default look
// (compatto.css) before any script runs; a look the person changed is also kept as plain variables for
// public/theme-boot.js, so the next start paints it at once.
import { applyDensity, applyTheme, colorTheme, contrast, densityVariables, densityWith, over, themeVariables, type DensityDef, type ThemeScheme } from '@acaprino/sigrid';
import { readPreference, savePreference } from '../lib/preferences';
import { COMPATTO_PICK, COMPATTO_SHELL, COMPATTO_TONE, QAMILLE_DENSITY } from './compatto';
import { DEFAULT_LOOK, lookPick, lookVariables, qamilleColors, readLook, sameLook, type Look, type LookDensity, type LookParts } from './look';

/** The key of the look in the preferences, and of the variables the first paint reads (public/theme-boot.js). */
export const LOOK_KEY = 'look';
export const LOOK_PAINT_KEY = 'look-paint';

const sigrid = { themeVariables, over, contrast };
const parts: LookParts = { colorTheme, pick: COMPATTO_PICK, tone: COMPATTO_TONE, shell: COMPATTO_SHELL };

/** Qamille's own density: Sigrid's `compact` as it is, under the app's id (compatto.ts). */
export const COMPATTO_DENSITY: DensityDef = densityWith('compact', QAMILLE_DENSITY);

/** The densities the settings offer, in order (Sigrid's `DensityChoice` draws each to scale): compact, normal, large. */
export const QAMILLE_DENSITIES: readonly DensityDef[] = [COMPATTO_DENSITY, densityWith('normal', {}), densityWith('large', {})];

/** The definition of a look's density, and the look's word for a definition. */
export const densityOfLook = (density: LookDensity): DensityDef => (density === 'compact' ? COMPATTO_DENSITY : QAMILLE_DENSITIES.find((d) => d.id === density)!);
export const lookOfDensity = (density: DensityDef): LookDensity => (density === COMPATTO_DENSITY ? 'compact' : (density.id as LookDensity));

export function savedLook(): Look {
  return readLook(readPreference(LOOK_KEY));
}

/** The pick of a look in a scheme, for Sigrid's previews (the tone cards). */
export function pickOf(look: Look, scheme: ThemeScheme) {
  return lookPick(look, scheme, parts);
}

/** Draws `root` in the look and the scheme, at once. */
export function applyLook(root: HTMLElement, look: Look, scheme: ThemeScheme): void {
  const pick = pickOf(look, scheme);
  applyTheme(root, pick);
  for (const [name, value] of Object.entries(qamilleColors(themeVariables(pick), over, contrast))) root.style.setProperty(name, value);
  applyDensity(root, densityOfLook(look.density));
}

/**
 * Keeps the look, and what the first paint needs of it: the variables of each scheme and of the density. The default
 * look keeps nothing: the stylesheet is already that.
 */
export function saveLook(look: Look): void {
  savePreference(LOOK_KEY, JSON.stringify(look));
  if (sameLook(look, DEFAULT_LOOK)) {
    savePreference(LOOK_PAINT_KEY, '');
    return;
  }
  const shared = densityVariables(densityOfLook(look.density));
  savePreference(
    LOOK_PAINT_KEY,
    JSON.stringify({
      light: { ...lookVariables(pickOf(look, 'light'), sigrid), ...shared },
      dark: { ...lookVariables(pickOf(look, 'dark'), sigrid), ...shared },
    }),
  );
}
