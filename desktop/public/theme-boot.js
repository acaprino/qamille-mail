// Runs before the stylesheet paints, so a dark workspace never starts on a white page.
// Same rule as resolvedAppearance() in src/lib/appearance.ts: no saved choice means
// "system" (docs/aspetto-nativo.md).
let saved = null;
try {
  saved = localStorage.getItem('qamille:appearance') ?? localStorage.getItem('qemille:appearance') ?? localStorage.getItem('sparklone:appearance');
} catch {
  // Without storage the system theme decides.
}
const dark = saved === 'dark' || (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.dataset.scheme = dark ? 'dark' : 'light';
// Ignore old Compatto variables and caches that belong to a different saved choice.
try {
  const root = document.documentElement;
  const paint = JSON.parse(localStorage.getItem('qamille:look-paint') || 'null');
  if (paint && paint.theme === root.dataset.theme && paint.look === localStorage.getItem('qamille:look')) {
    const { density, tone } = JSON.parse(paint.look);
    const colors = paint[root.dataset.scheme];
    if (colors && paint.sizes && ['compact', 'normal', 'large'].includes(density) && ['calm', 'balanced', 'vivid'].includes(tone)) {
      root.dataset.density = density;
      // The room around the panels follows the density (src/theme/compatto.ts).
      root.dataset.room = { compact: 'compact', normal: 'regular', large: 'airy' }[density];
      root.dataset.tone = tone;
      for (const [name, value] of Object.entries(colors)) {
        if (/^--[a-z0-9-]+$/.test(name) && typeof value === 'string' && /^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(value)) root.style.setProperty(name, value);
      }
      for (const [name, value] of Object.entries(paint.sizes)) {
        if (/^--density-[a-z-]+$/.test(name) && typeof value === 'string' && /^\d+px$/.test(value)) root.style.setProperty(name, value);
      }
    }
  }
} catch {
  // A value that cannot be read leaves the default look.
}
