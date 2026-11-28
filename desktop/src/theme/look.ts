// The look of Qamille, as the person chose it. Qamille picks one colour, the accent (compatto.ts), and Sigrid's
// `colorTheme` and theme engine give all the rest; a look is that pick with the person's own accent, a light or a dark
// sidebar, one of the engine's three tones and one of its densities. Qamille writes no colour: the few colours only
// Qamille has (a priority, the summary box, the hover of a row…) are mixes of the engine's tokens (`qamilleColors`), so
// they follow every choice, in both schemes.
//
// Only `import type`: the module loads under plain Node (scripts/theme-css.mjs, the tests), and what needs Sigrid at
// run time (`colorTheme`, `over`, `contrast`, `themeVariables`) is given by the caller.
import type { ColorThemePick, ThemeDef, ThemePick, ThemeScheme, ThemeTone } from '@acaprino/sigrid';

/** The sidebar: the light lane of Sigrid's colour theme (Qamille's own), or the engine's dark column. */
export const LOOK_SIDEBARS = ['light', 'dark'] as const;
export type LookSidebar = (typeof LOOK_SIDEBARS)[number];

/** Sigrid's three tones; `balanced` is Qamille as designed. */
export const LOOK_TONES = ['calm', 'balanced', 'vivid'] as const;
export type LookTone = (typeof LOOK_TONES)[number];

/** Sigrid's three densities; `compact` (controls of 32, 28 and 24px, rows of 32px) is Qamille's own. */
export const LOOK_DENSITIES = ['compact', 'normal', 'large'] as const;
export type LookDensity = (typeof LOOK_DENSITIES)[number];

export interface Look {
  /** The accent as `#rrggbb`, or null: Qamille's indigo. */
  readonly accent: string | null;
  readonly sidebar: LookSidebar;
  readonly tone: LookTone;
  readonly density: LookDensity;
}

/** Qamille as it is designed. */
export const DEFAULT_LOOK: Look = { accent: null, sidebar: 'light', tone: 'balanced', density: 'compact' };

const isColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const among = <T extends string>(value: unknown, allowed: readonly T[], otherwise: T): T => ((allowed as readonly unknown[]).includes(value) ? (value as T) : otherwise);

/** A look read from anywhere (a saved value, as text or as an object): only what is valid stays, the rest is the default. */
export function readLook(saved: unknown): Look {
  let value = saved;
  if (typeof saved === 'string') {
    try {
      value = JSON.parse(saved);
    } catch {
      return DEFAULT_LOOK;
    }
  }
  if (typeof value !== 'object' || value === null) return DEFAULT_LOOK;
  const v = value as Record<string, unknown>;
  return {
    accent: isColor(v['accent']) ? v['accent'].toLowerCase() : null,
    sidebar: among(v['sidebar'], LOOK_SIDEBARS, DEFAULT_LOOK.sidebar),
    tone: among(v['tone'], LOOK_TONES, DEFAULT_LOOK.tone),
    density: among(v['density'], LOOK_DENSITIES, DEFAULT_LOOK.density),
  };
}

export const sameLook = (a: Look, b: Look) => a.accent === b.accent && a.sidebar === b.sidebar && a.tone === b.tone && a.density === b.density;

/** The tone a preset saves, as Sigrid's `presetTone` does; `balanced` is Qamille's own tone. */
export function lookTone(tone: LookTone, compattoTone: ThemeTone): ThemeTone | null {
  return tone === 'calm' ? { intensity: 'faded', light: 'theme' } : tone === 'balanced' ? compattoTone : null;
}

/** What a look needs of Sigrid and of Qamille's parameters (compatto.ts) to become a pick of the engine. */
export interface LookParts {
  readonly colorTheme: (pick: ColorThemePick) => ThemeDef;
  readonly pick: ColorThemePick;
  readonly tone: ThemeTone;
}

/**
 * What the engine is asked for: Sigrid's colour theme of the accent (the person's, or Qamille's own), with the dark
 * column in place of its light lane when the person chose it. Nothing else is a choice: the grays, the surfaces and
 * the corners are Sigrid's.
 */
export function lookPick(look: Look, scheme: ThemeScheme, parts: LookParts): ThemePick {
  const theme = parts.colorTheme(look.accent === null ? parts.pick : { ...parts.pick, color: look.accent });
  return { theme: look.sidebar === 'dark' ? { ...theme, sidebar: 'scura' } : theme, scheme, tone: lookTone(look.tone, parts.tone) };
}

/** `fg` at `alpha` over `bg`, both `#rrggbb`: Sigrid's `over`. */
export type Over = (fg: string, bg: string, alpha: number) => string;
/** The WCAG contrast of two `#rrggbb`: Sigrid's `contrast`. */
export type Contrast = (a: string, b: string) => number;

/** `fg`, moved towards `ink` by tenths until it reads at 4.5:1 on `bg`; as it is when it already does. */
function readable(fg: string, ink: string, bg: string, over: Over, contrast: Contrast): string {
  for (let step = 0; step <= 10; step += 1) {
    const colour = step === 0 ? fg : over(ink, fg, step / 10);
    if (contrast(colour, bg) >= 4.5) return colour;
  }
  return ink;
}

/**
 * The colours only Qamille has, from the engine's tokens of a pick (`themeVariables`): each is one of Sigrid's
 * colours, or one over another. No colour is written here, so a new accent, tone or scheme moves them all.
 */
export function qamilleColors(colors: Readonly<Record<string, string>>, over: Over, contrast: Contrast): Record<string, string> {
  const c = (name: string) => {
    const value = colors[`--color-${name}`];
    if (!value) throw new Error(`Sigrid's theme has no --color-${name}`);
    return value.slice(0, 7);
  };
  return {
    // A row under the pointer (Sigrid's own hover is the ink at 4 to 6%): as much of the ink, up to 4%, as leaves the
    // muted text of the row readable on it.
    '--hover': [0.04, 0.03, 0.02, 0.01].map((share) => over(c('ink'), c('raised'), share)).find((fill) => contrast(c('ink-mute'), fill) >= 4.5) ?? c('raised'),
    // The box of the summary: a breath of the accent on the sheet.
    '--summary-bg': over(c('primary'), c('raised'), 0.06),
    '--summary-border': over(c('primary'), c('raised'), 0.2),
    // The accent as text on the selection fill (a chosen tab, a count): the accent itself where it reads, as in
    // Compatto, and otherwise moved towards the selection's own ink until it does.
    '--accent-on-selected': readable(c('accent'), c('selected-ink'), c('selected'), over, contrast),
    // Counts and labels: quiet fills.
    '--badge': c('selected'),
    '--label-bg': over(c('line'), c('raised'), 0.58),
    '--label-text': c('ink-soft'),
    // A priority is a warning: Sigrid's status colour and its soft background; its mark is Sigrid's amber.
    '--priority-text': c('warning'),
    '--priority-mark': c('mark-5'),
    '--priority-bg': c('warning-soft'),
    '--priority-wash': over(c('warning-soft'), c('raised'), 0.42),
    '--danger-border': over(c('destructive'), c('destructive-soft'), 0.22),
    // The colours of the labels: five of Sigrid's data colours (blue, violet, emerald, amber, pink).
    '--label-1': c('mark-11'),
    '--label-2': c('mark-14'),
    '--label-3': c('mark-8'),
    '--label-4': c('mark-5'),
    '--label-5': c('mark-17'),
  };
}

/** Everything a look writes on the root for a scheme: the engine's variables and Qamille's own on top of them. */
export function lookVariables(pick: ThemePick, sigrid: { themeVariables: (pick: ThemePick) => Record<string, string>; over: Over; contrast: Contrast }): Record<string, string> {
  const engine = sigrid.themeVariables(pick);
  return { ...engine, ...qamilleColors(engine, sigrid.over, sigrid.contrast) };
}
