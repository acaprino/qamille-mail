/** An account's colour, [r, g, b, …] in 0..255, as #rrggbb: the form Sigrid's `Dot` and marks take. */
export const accountHex = (rgb: number[]) =>
  `#${rgb.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;
