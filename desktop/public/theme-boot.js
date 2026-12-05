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
// A look the person changed (Settings → Colours and density) is kept as plain variables for each scheme (src/theme/apply-look.ts),
// so the first paint is already theirs. The default look keeps nothing: the stylesheet is that.
try {
  const paint = JSON.parse(localStorage.getItem('qamille:look-paint') || 'null');
  const variables = paint && paint[dark ? 'dark' : 'light'];
  if (variables && typeof variables === 'object') {
    for (const name of Object.keys(variables)) {
      if (name.startsWith('--') && typeof variables[name] === 'string') document.documentElement.style.setProperty(name, variables[name]);
    }
  }
} catch {
  // A value that cannot be read leaves the default look.
}
