// The wait for a Google sign-in in the browser, and its failure: Sigrid's Dialog, its title naming the window, the
// failure in a Note, «Riprova» the one solid action (Sigrid R3). Settings mounts it while the sign-in runs and
// unmounts it to close it, so the focus goes back to the button that opened it (useReturnFocus).
import { useRef } from 'react';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import { Column, Text } from '../ui/Layout';
import Note from '../ui/Note';
import { useReturnFocus } from '../lib/focus-return';
import { tr } from '../lib/i18n';

export type GoogleSignInDialogProps = {
  pending: boolean;
  error: string;
  hide: () => void;
  cancel: () => void;
  retry: () => void;
  /** Opens the guide to one's own Google client: absent where the edition carries one. */
  setup?: () => void;
};

export default function GoogleSignInDialog({ pending, error, hide, cancel, retry, setup }: GoogleSignInDialogProps) {
  // No node of its own: the focus goes back when it falls to <body> with the window.
  useReturnFocus(useRef<HTMLElement>(null));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) hide();
      }}
      title={tr('Accedi con Google', 'Sign in with Google')}
      description={error ? undefined : tr("Completa l'accesso nel browser", 'Complete sign-in in your browser')}
      footer={
        <>
          {pending && !error && (
            <Button variant="text" onClick={cancel}>
              {tr('Annulla accesso', 'Cancel sign-in')}
            </Button>
          )}
          <Button variant="secondary" onClick={hide}>
            {pending ? tr('Nascondi', 'Hide') : tr('Chiudi', 'Close')}
          </Button>
          {error && !pending && (
            <Button variant="primary" onClick={retry}>
              {tr('Riprova', 'Try again')}
            </Button>
          )}
        </>
      }
    >
      {error ? (
        <Column gap="sm" align="start">
          <Note tone="error" title={error} />
          {setup && (
            <Button variant="text" onClick={setup}>
              {tr("Come attivare l'accesso Google", 'How to set up Google sign-in')}
            </Button>
          )}
        </Column>
      ) : (
        <Column gap="sm">
          <Text as="p" variant="soft">
            {tr(
              'Inserisci email e password nella pagina di Google, poi autorizza l’accesso. Se hai già effettuato l’accesso, scegli il tuo account.',
              'Enter your email and password on Google’s page, then approve access. If you are already signed in, just choose your account.',
            )}
          </Text>
          <Text as="p" variant="muted">
            {tr(
              'Nascondendo la finestra l’accesso continua. Puoi annullarlo fino alla verifica dell’indirizzo Google. L’attesa del browser termina dopo 5 minuti.',
              'Hiding this window keeps sign-in running. You can cancel until Google verifies your address. The browser wait ends after 5 minutes.',
            )}
          </Text>
        </Column>
      )}
    </Dialog>
  );
}
