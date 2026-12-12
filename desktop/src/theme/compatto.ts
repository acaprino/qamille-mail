// Both the desktop windows and the plain Node first-paint generator use this recipe.
// Inject the synced Sigrid exports because the Vite alias does not exist in Node.
import type { ThemeScheme } from '@acaprino/sigrid';
import type { Look } from './look';

type Engine = Pick<typeof import('@acaprino/sigrid'), 'extendTheme' | 'themeSpec' | 'presetTone'>;

export function createLookEngine({ extendTheme, themeSpec, presetTone }: Engine) {
  const preset = extendTheme('ashfall', {
    // design-check-ignore-next-line color-value: Qamille's indigo is the seed of the palette.
    color: '#4f46e5',
    spot: null,
    density: 'compact',
    // The field edge must meet 3:1 on the raised surface even in dark mode.
    look: { controls: 'strong' },
  });

  function options(look: Look, scheme: ThemeScheme) {
    return { scheme, color: look.accent ?? preset.color, tone: presetTone(look.tone), density: look.density };
  }

  function pickOf(look: Look, scheme: ThemeScheme) {
    const { color, tone } = options(look, scheme);
    return { theme: themeSpec({ theme: preset, color }), scheme, tone };
  }

  return { preset, options, pickOf };
}
