// The one-time notice about the old local compute mode (wave 2, E10): semantic search and
// transcription now need a server. It points to the Docker guide, offers to free the space of the
// downloaded models (always behind a confirmation in this window, never a browser `confirm()`)
// and goes away for good with «Ho capito».
import { useEffect, useState } from 'react';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import { Column } from '../ui/Layout';
import Note from '../ui/Note';
import { call, errorText } from '../lib/api';
import { tr } from '../lib/i18n';
import { SERVER_GUIDE_URL } from '../lib/types';

type LegacyLocalStatus = { show: boolean; models_bytes: number; had_server: boolean; guide_url: string };

function gigabytes(bytes: number): string {
  const value = bytes / 1_000_000_000;
  return value >= 0.1 ? `${value.toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;
}

export default function LegacyLocalNotice({ onerror }: { onerror: (message: string) => void }) {
  const [status, setStatus] = useState<LegacyLocalStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void call<LegacyLocalStatus>('legacy_local_status')
      .then((value) => live && setStatus(value))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      setStatus(await call<LegacyLocalStatus>('legacy_local_status'));
    } catch (e) {
      onerror(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (!status?.show) return null;
  const guide = status.guide_url || SERVER_GUIDE_URL;
  const space = gigabytes(status.models_bytes);
  return (
    <>
      {/* Sigrid's Note: an information is met in the page's order, never announced (a live role would read it at once). */}
      <Column pad="sm">
        <Note
          title={tr('Il calcolo sul tuo PC è cambiato', 'The compute on your PC has changed')}
          actions={
            <>
              <Button variant="secondary" onClick={() => void call('open_link', { url: guide }).catch((e) => onerror(errorText(e)))}>
                {tr('Apri la guida', 'Open the guide')}
              </Button>
              {status.models_bytes > 0 && (
                <Button variant="secondary" disabled={busy} onClick={() => setConfirming(true)}>
                  {tr(`Libera spazio (${space})`, `Free space (${space})`)}
                </Button>
              )}
              <Button variant="primary" disabled={busy} onClick={() => void run(() => call('legacy_local_dismiss'))}>
                {tr('Ho capito', 'I understand')}
              </Button>
            </>
          }
        >
          {tr(
            'Ricerca per significato e trascrizione ora richiedono un server. Puoi avviarlo sul tuo PC con Docker.',
            'Semantic search and transcription now require a server. You can start it on your PC with Docker.',
          )}
        </Note>
      </Column>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={tr('Liberare lo spazio dei modelli?', 'Free the space of the models?')}
        description={tr(
          `Si cancellano i modelli scaricati dalla modalità locale (${space}). Posta e indice restano.`,
          `The models downloaded by the local mode are deleted (${space}). Mail and the index stay.`,
        )}
        confirmLabel={tr('Libera spazio', 'Free space')}
        busy={busy}
        onConfirm={() =>
          void run(async () => {
            await call('legacy_local_free_space', { confirmed: true });
            setConfirming(false);
          })
        }
      />
    </>
  );
}
