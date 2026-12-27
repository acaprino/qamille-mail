// A window over the page, drawn by Sigrid's Dialog: its title at the top with the close button, its buttons at the foot
// (`footer`), and only what is between them scrolls. Esc and the close button call `onOpenChange(false)`. The app
// imports it from here; `Modal` stays for the windows not moved to it yet.
import { useEffect, type ComponentProps } from 'react';
import { Dialog as SigridDialog } from '@acaprino/sigrid/components';

export default function Dialog(props: ComponentProps<typeof SigridDialog>) {
  const { restoreFocusTo } = props;
  // Sigrid gives the focus back when `open` turns false: a caller that closes the window by unmounting it leaves it on <body>.
  useEffect(
    () => () => {
      if (document.activeElement === document.body) restoreFocusTo?.current?.focus();
    },
    [restoreFocusTo],
  );
  return <SigridDialog {...props} />;
}
