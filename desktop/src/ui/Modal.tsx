// A centred dialog that opens as soon as it is mounted, drawn by Sigrid's Dialog (Ark UI's dialog, since Sigrid 6). Esc calls `onClose`
// (the caller then unmounts it); a click on the veil does not: a half-filled form must not vanish on a stray click, and
// neither does the Esc that confirms an IME candidate. The focus stays inside while it is open and goes back to the element
// that had it when it closes. `size` is `sm`, `md` (default) or `lg`: the widths are Qamille's tokens, given to Sigrid's
// window. Sigrid's window has a close button of its own (its words name it). While notices show, it stands above them, as
// Sigrid's own `Dialog` does: an error stays until it is closed, and it would cover the buttons at the foot.
import { useMemo, useRef, type CSSProperties, type HTMLAttributes, type RefObject } from 'react';
import { DialogContent, DialogRoot } from '@acaprino/sigrid/primitives';
export { DialogFooter as ModalFooter } from '@acaprino/sigrid/primitives';
import { imeComposing } from '../lib/ime';
import { useReturnFocus } from '../lib/focus-return';

export type ModalProps = HTMLAttributes<HTMLDivElement> & {
  size?: 'sm' | 'md' | 'lg';
  onClose?: () => void;
  'aria-labelledby'?: string;
  /** Where the focus starts; by default the first control. A confirmation whose first button
   *  deletes something starts on its Cancel, so Enter right after opening deletes nothing. */
  initialFocus?: () => HTMLElement | null;
};

/** Where the notices end, from the bottom of the window: the variables are written by Sigrid's Toasts and frame. */
export const NOTICES = 'var(--toasts-room, 0px) + min(var(--toasts-foot, var(--bottom-bar-room, 0px)), var(--toasts-room, 0px) * 100)';

export default function Modal({ size = 'md', onClose, initialFocus, 'aria-label': ariaLabel, className, style, children, ...rest }: ModalProps) {
  // The caller closes the dialog by unmounting it, which gives the dialog no chance to restore the focus.
  const content = useRef<HTMLDivElement>(null);
  useReturnFocus(content);
  const box: CSSProperties = {
    width: `min(var(--modal-${size}), calc(100vw - 48px))`,
    maxWidth: 'none',
    marginBottom: `calc(${NOTICES})`,
    maxHeight: `calc(100% - 2rem - (${NOTICES}))`,
    ...style,
  };
  // Sigrid takes where the focus starts as a ref: this one reads the caller's choice when the dialog asks for it.
  const latestFocus = useRef(initialFocus);
  latestFocus.current = initialFocus;
  const startsOn = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return latestFocus.current?.() ?? null;
      },
      set current(_node) {
        // Read only: the caller's function is the answer.
      },
    }),
    [],
  );
  return (
    <DialogRoot
      open
      closeOnInteractOutside={false}
      onEscapeKeyDown={(event: KeyboardEvent) => {
        if (imeComposing(event)) event.preventDefault();
      }}
      onOpenChange={(open: boolean) => {
        if (!open) onClose?.();
      }}
    >
      <DialogContent
        ref={content}
        aria-label={ariaLabel}
        className={className}
        style={box}
        initialFocus={initialFocus ? startsOn : undefined}
        {...rest}
      >
        {children}
      </DialogContent>
    </DialogRoot>
  );
}
