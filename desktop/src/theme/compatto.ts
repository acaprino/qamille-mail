// Qamille's look as Sigrid's parameters: «Compatto», the only look the app has (the user chooses light, dark or the
// system's). Qamille picks one colour, the accent; Sigrid's `colorTheme` gives the grays, the sidebar, the surfaces and
// the corners, in light and in dark, and its theme engine computes every token from them. Qamille writes no colour of its
// own for what the engine owns. `npm run theme:css` turns the pick into src/theme/compatto.css, which
// tests/theme-css.mjs keeps equal to the engine's output.
//
// The plain `import type` leaves nothing at run time: the module loads in Node (scripts/theme-css.mjs, the tests).
import type { ColorThemePick, DensityOverride, ThemeDef, ThemeTone } from '@acaprino/sigrid';

/**
 * Qamille's colour: only the accent (an indigo), and no second loud colour (`spot: null`): left absent, the engine works one out from
 * the accent (a lime, which it then has to move in light) and Sigrid's badges, dots and today marks would turn from indigo to it.
 */
export const COMPATTO_PICK: ColorThemePick = { id: 'compatto', label: 'Compatto', color: '#4f46e5', spot: null };

/** As designed: the default tone (Vivid) would move the indigo to a more saturated, darker one. */
export const COMPATTO_TONE: ThemeTone = { intensity: 'theme', light: 'theme' };

/**
 * Qamille's density: Sigrid's `compact` as it is (32/28/24 px controls: the dense bars, such as a toolbar, are 28 px), under the
 * app's own id.
 */
export const QAMILLE_DENSITY: DensityOverride = { id: 'compatto', label: 'Compatto' };

/**
 * A little of Imago's shell, the look of the suite's other apps, as parameters Sigrid's engine already has: its corners
 * (4, 6 and 10 px), the keys drawn as caps, and the chosen tab marked by its weight and a line in the accent. Imago's
 * system font, its stronger control borders and its two planes are not taken: Qamille keeps Sigrid's own.
 */
export const COMPATTO_SHELL = {
  shape: 'soft',
  radii: { sm: 4, md: 6, lg: 10, xl: 10 },
  keys: 'boxed',
  tabs: 'bold',
} satisfies Partial<ThemeDef>;
