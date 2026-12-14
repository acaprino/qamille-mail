import { useEffect } from 'react';
import Button from '../ui/Button';
import { SettingRow } from '../ui/Field';
import { Cluster } from '../ui/Layout';
import Note from '../ui/Note';
import { call, errorText } from '../lib/api';
import { tr } from '../lib/i18n';
import { useReactive } from '../lib/store';

type MailHandlerStatus = { registered: boolean; name: string; installed: boolean; supported: boolean; chosen: boolean };

/** Settings → General → Windows: Qamille for the mailto: links of other programs (src-tauri/src/
 *  mail_handler.rs). Windows lets only the person choose the default mail app: the button says to Windows
 *  that this copy can open them and opens Settings > Default apps on its entry. The state is read again
 *  each time the window comes back to the front, since the choice is made there. The installed
 *  Professional's installer writes its entry, and removes it: there is no «Smetti» for it. */
export default function MailtoSettings() {
  const state = useReactive(() => ({ status: null as MailHandlerStatus | null, busy: false, error: '' }));

  useEffect(() => {
    let current = true;
    const read = () =>
      void call<MailHandlerStatus>('mail_handler_status')
        .then((status) => {
          if (!current) return;
          // A first reading that failed is over once one succeeds.
          if (!state.status) state.error = '';
          state.status = status;
        })
        .catch((error) => current && (state.error = errorText(error)));
    read();
    window.addEventListener('focus', read);
    return () => {
      current = false;
      window.removeEventListener('focus', read);
    };
  }, []);

  async function run(command: 'mail_handler_register' | 'mail_handler_unregister') {
    state.error = '';
    state.busy = true;
    try {
      await call(command);
    } catch (error) {
      state.error = errorText(error);
    } finally {
      // What Windows has now, whatever failed.
      state.status = await call<MailHandlerStatus>('mail_handler_status').catch(() => state.status);
      state.busy = false;
    }
  }

  const status = state.status;
  const title = tr('Link mailto degli altri programmi', 'Mailto links in other programs');
  const error = state.error && <Note tone="error" title={state.error} />;
  // The first reading failed: what Windows has is unknown, but the reason is said, never a missing row.
  if (!status)
    return error ? (
      <>
        <SettingRow label={title} />
        {error}
      </>
    ) : null;
  if (!status.supported) return null;
  return (
    <>
      <SettingRow
        label={title}
        description={
          <>
            {status.chosen
              ? tr(`Windows apre i link mailto con ${status.name}: diventano un nuovo messaggio, da rileggere e inviare.`, `Windows opens mailto links with ${status.name}: each becomes a new message, to read and send.`)
              : status.registered
                ? tr(`${status.name} è tra le app che Windows offre per i link mailto: sceglila in Impostazioni → App predefinite.`, `${status.name} is among the apps Windows offers for mailto links: choose it in Settings → Default apps.`)
                : tr('Un link mailto in un altro programma può aprire un nuovo messaggio in Qamille. La scelta la fai in Windows: il pulsante apre la pagina delle app predefinite.', 'A mailto link in another program can open a new message in Qamille. You choose it in Windows: the button opens the Default apps page.')}
            {status.registered && !status.installed &&
              tr(' «Smetti» toglie Qamille da quelle app; se era la scelta, Windows chiederà quale usare.', ' “Stop” removes Qamille from those apps; if it was the one chosen, Windows will ask which to use.')}
          </>
        }
        control={
          // Both quiet: the page's one solid action is «Save changes» (Sigrid R3).
          <Cluster>
            <Button variant="secondary" disabled={state.busy} onClick={() => void run('mail_handler_register')}>
              {status.registered ? tr('Apri le app predefinite di Windows', 'Open Windows Default apps') : tr('Usa Qamille per i link mailto', 'Use Qamille for mailto links')}
            </Button>
            {status.registered && !status.installed && (
              <Button
                variant="text"
                // Its name starts with the word it shows, and says what stops (heard alone, from the keyboard).
                aria-label={tr('Smetti di usare Qamille per i link mailto', 'Stop using Qamille for mailto links')}
                disabled={state.busy}
                onClick={() => void run('mail_handler_unregister')}
              >
                {tr('Smetti', 'Stop')}
              </Button>
            )}
          </Cluster>
        }
      />
      {error}
    </>
  );
}
