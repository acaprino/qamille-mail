import { applyThemePreset, contrast, densityById, densityVariables, extendTheme, over, presetTone, themeSpec, themeVariables, type ThemeScheme } from '@acaprino/sigrid';
import { readPreference, savePreference } from '../lib/preferences';
import { createLookEngine } from './compatto';
import { DEFAULT_LOOK, lookVariables, qamilleColors, readLook, sameLook, type Look } from './look';

const LOOK_KEY = 'look';
const LOOK_PAINT_KEY = 'look-paint';

const sigrid = { themeVariables, over, contrast };
export const { preset, presets, options, pickOf } = createLookEngine({ extendTheme, themeSpec, presetTone });

export function savedLook(): Look {
  return readLook(readPreference(LOOK_KEY));
}

export function applyLook(root: HTMLElement, look: Look, scheme: ThemeScheme): void {
  applyThemePreset(root, presets[look.density], options(look, scheme));
  const colors = themeVariables(pickOf(look, scheme));
  for (const [name, value] of Object.entries(qamilleColors(colors, over, contrast))) root.style.setProperty(name, value);
}

// Cache only the variable part of the preset. The stylesheet already includes fonts and geometry.
function cachePaint(look: Look): void {
  if (sameLook(look, DEFAULT_LOOK)) {
    savePreference(LOOK_PAINT_KEY, '');
    return;
  }
  const colors = (scheme: ThemeScheme) =>
    Object.fromEntries(Object.entries(lookVariables(pickOf(look, scheme), sigrid)).filter(([, value]) => value.startsWith('#')));
  savePreference(LOOK_PAINT_KEY, JSON.stringify({
    theme: preset.id,
    look: JSON.stringify(look),
    sizes: densityVariables(densityById(look.density)),
    light: colors('light'),
    dark: colors('dark'),
  }));
}

// Recreate the derived cache on upgrade even if the person never reopens Settings.
export function initializeLook(root: HTMLElement, scheme: ThemeScheme): void {
  const look = savedLook();
  applyLook(root, look, scheme);
  if (!sameLook(look, DEFAULT_LOOK)) cachePaint(look);
}

export function saveLook(look: Look): void {
  savePreference(LOOK_KEY, JSON.stringify(look));
  cachePaint(look);
}
