// A new version of the installed Professional, downloaded and verified (src-tauri/src/updates.rs): it is said in the
// status strip of the frame (AppShell's `status`) until the person acts, never in a toast that goes away by itself.
// «Riavvia e aggiorna» quits as «Esci» does, through the close guards: a guard that keeps the window keeps Qamille as it
// is, with the line still there. «Novità» shows the release notes. Builds without the updater never announce anything,
// so the line never shows there.
import { useEffect, useState } from 'react';
import Button from '../ui/Button';
import { Cluster, Text } from '../ui/Layout';
import Popover from '../ui/Popover';
import Prose from '../ui/Prose';
import { call, desktop, errorText } from '../lib/api';
import { tr } from '../lib/i18n';

export type UpdateInfo = { version: string; notes: string };

/** The update ready to install, or `null`: asked once (a reload), then announced by the backend. */
export function useUpdateReady(): UpdateInfo | null {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    // A package ready before this page loaded (a reload) is asked for; a later one is announced.
    void call<UpdateInfo | null>('update_status')
      .then((ready) => {
        if (!disposed && ready) setUpdate(ready);
      })
      .catch(() => {});
    void import('@tauri-apps/api/event')
      .then(({ listen }) => listen<UpdateInfo>('update-available', (event) => setUpdate(event.payload)))
      .then((unlisten) => (disposed ? unlisten() : (stop = unlisten)))
      .catch(() => {});
    return () => {
      disposed = true;
      stop?.();
    };
  }, []);
  return update;
}

export default function UpdateNotice({ update, onerror }: { update: UpdateInfo; onerror: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const notes = update.notes.trim();
  return (
    <Cluster gap="sm" wrap={false} data-update="">
      <Text variant="strong">
        {tr(`È pronta la versione ${update.version} di Qamille`, `Qamille ${update.version} is ready`)}
      </Text>
      {notes && (
        <Popover
          label={tr('Novità della versione', 'What is new')}
          trigger={<Button variant="text">{tr('Novità', 'What’s new')}</Button>}
        >
          <Prose>
            <p>{notes}</p>
          </Prose>
        </Popover>
      )}
      <Button
        variant="secondary"
        disabled={busy}
        tip={tr('Qamille si chiude come con Esci, poi si riapre aggiornato.', 'Qamille quits as with Quit, then opens again updated.')}
        onClick={() => {
          setBusy(true);
          void call('update_install')
            .catch((error) => onerror(errorText(error)))
            .finally(() => setBusy(false));
        }}
      >
        {tr('Riavvia e aggiorna', 'Restart and update')}
      </Button>
    </Cluster>
  );
}
