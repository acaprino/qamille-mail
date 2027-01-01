// Qamille's icon, drawn by Sigrid's `Icon` in the pack in context. The call sites keep asking for a size in pixels: it is
// snapped to a step of Sigrid's scale (12, 16, 20, 28, 32, 36). Omakase draws for 16, 20 and 24px, so 14px goes to 16: a
// drawing made for 16px and shrunk to 14 puts its lines between two pixels. The weight is the pack's own, so `stroke` is accepted
// and ignored: every visible difference from the old drawing is accepted (the owner's ruling).
import { Icon as SigridIcon } from '@acaprino/sigrid/primitives';
import { sigridIcon } from './icon-names';

function sizeClass(size: number): string {
  if (size <= 13) return 'size-3';
  if (size <= 18) return 'size-4';
  if (size <= 22) return 'size-5';
  if (size <= 31) return 'size-7';
  if (size <= 35) return 'size-8';
  return 'size-9';
}

export type IconProps = { name: string; size?: number; stroke?: number };

export default function Icon({ name, size = 20 }: IconProps) {
  return <SigridIcon name={sigridIcon(name)} className={sizeClass(size)} />;
}
