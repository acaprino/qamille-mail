// Both the desktop windows and the plain Node first-paint generator use this recipe.
// Inject the synced Sigrid exports because the Vite alias does not exist in Node.
import type { ThemeScheme } from '@acaprino/sigrid';
import type { Look } from './look';

type Engine = Pick<typeof import('@acaprino/sigrid'), 'extendTheme' | 'themeSpec' | 'presetTone'>;

// The room around the panels follows the density, so a denser list also gets tighter padding around it.
const ROOM = { compact: 'compact', normal: 'regular', large: 'airy' } as const;

export function createLookEngine({ extendTheme, themeSpec, presetTone }: Engine) {
  const presetFor = (density: Look['density']) =>
    extendTheme('ashfall', {
      // design-check-ignore-next-line color-value: Qamille's ocean blue is the seed of the palette.
      color: '#006c9c',
      spot: null,
      density,
      // The field edge must meet 3:1 on the raised surface even in dark mode.
      look: { controls: 'strong', room: ROOM[density], navMark: 'edge' },
      tints: { sidebar: { role: 'primary', shade: 'soft', grade: -12, saturation: 45 }, titleBar: { role: 'primary', shade: 'soft', grade: -12, saturation: 45 } },
    });
  const presets = { compact: presetFor('compact'), normal: presetFor('normal'), large: presetFor('large') };
  // The default look's preset: the windows' first paint (index.html, compatto.css) is drawn from it.
  const preset = presets.compact;

  function options(look: Look, scheme: ThemeScheme) {
    return { scheme, color: look.accent ?? preset.color, tone: presetTone(look.tone), density: look.density };
  }

  function pickOf(look: Look, scheme: ThemeScheme) {
    const { color, tone } = options(look, scheme);
    return { theme: themeSpec({ theme: presets[look.density], color }), scheme, tone };
  }

  return { preset, presets, options, pickOf };
}
