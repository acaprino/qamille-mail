import { COLORS } from '../ui/colors';
import { windowColor } from './native-window';
import type { Account } from './types';

/** An account's colour, [r, g, b, …] in 0..255, as #rrggbb: the form Sigrid's `Dot` and marks take. */
export const accountHex = (rgb: number[]) =>
  `#${rgb.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;

// Older Gmail accounts all have the same blue. Reserve every saved colour before assigning unused ones for display.
export function distinctAccountColors(accounts: Account[]): Account[] {
  const saved = new Set(accounts.map((account) => accountHex(account.color)));
  if (saved.size === accounts.length) return accounts;
  const available = COLORS.filter((color) => !saved.has(color));
  const replacements = new Map<number, number[]>();
  const seen = new Set<string>();
  for (const account of [...accounts].sort((a, b) => a.id - b.id)) {
    const color = accountHex(account.color);
    if (seen.has(color)) {
      const next = available.shift();
      if (next) replacements.set(account.id, windowColor(next) ?? account.color);
    }
    seen.add(color);
  }
  return accounts.map((account) => ({ ...account, color: replacements.get(account.id) ?? account.color }));
}
