import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef } from 'react';
import Button from '../ui/Button';
import { FieldGroup, FieldRow } from '../ui/Field';
import { Column, Heading, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Switch from '../ui/Switch';
import { call, desktop, errorText } from '../lib/api';
import { backendText, tr } from '../lib/i18n';
import { useReactive } from '../lib/store';
import type { SummaryStatus, Workspace } from '../lib/types';

/** Settings → Assistant: the summaries of the conversations that the service writes in the background. Nothing is sent
 *  before the switch of an account is on, and the page says first which service receives the mail and how much of it. */
export default function SummarySettings({ workspace }: { workspace: Workspace }) {
  const state = useReactive(() => ({ rows: [] as SummaryStatus[], busy: false, error: '', unread: '' }));
  const reading = useRef(0);

  async function refresh() {
    const request = ++reading.current;
    try {
      const rows = await call<SummaryStatus[]>('summaries_status');
      if (request !== reading.current) return;
      state.rows = rows;
      state.unread = '';
    } catch (error) {
      if (request === reading.current) state.unread = errorText(error);
    }
  }
  async function configure(row: SummaryStatus, service: string | null, paused = false) {
    state.busy = true;
    state.error = '';
    try {
      await call('configure_summaries', { accountId: row.account_id, service, paused });
    } catch (error) {
      state.error = errorText(error);
    } finally {
      state.busy = false;
      await refresh();
    }
  }
  // Again when the provider is saved: the workspace is read anew.
  useEffect(() => void refresh(), [workspace]);
  useEffect(() => {
    let current = true;
    let stop: (() => void) | undefined;
    if (desktop)
      listen('summaries-changed', () => void refresh())
        .then((unlisten) => (current ? (stop = unlisten) : unlisten()))
        .catch(() => {});
    return () => {
      current = false;
      ++reading.current;
      stop?.();
    };
  }, []);

  const { rows } = state;
  const error = state.error || state.unread;
  if (!rows.length) return error ? <Note tone="error" title={error} /> : null;
  const { generator, daily, characters } = rows[0];

  function said(row: SummaryStatus) {
    const written = tr(`${row.ready} pronti`, `${row.ready} ready`);
    const waiting = tr(`${row.waiting} da scrivere`, `${row.waiting} to write`);
    switch (row.state) {
      case 'off':
        return generator ? tr(`Conversazioni recenti da riassumere: ${row.conversations}`, `Recent conversations to summarise: ${row.conversations}`) : undefined;
      case 'needs_service':
        return tr(`In attesa di un provider · ${written}`, `Waiting for a provider · ${written}`);
      case 'service_changed':
        return tr(`Fermi: il provider è cambiato · ${written}`, `Stopped: the provider changed · ${written}`);
      case 'paused':
        return tr(`In pausa · ${written} · ${waiting}`, `Paused · ${written} · ${waiting}`);
      case 'daily_limit':
        return tr(`Limite di oggi raggiunto · ${written} · ${waiting}`, `Today’s limit reached · ${written} · ${waiting}`);
      case 'retrying':
        return tr(`Fermi dopo un errore, riprovano da soli · ${written} · ${waiting}`, `Stopped after an error, tried again automatically · ${written} · ${waiting}`);
      case 'writing':
        return tr(`In corso · ${written} · ${waiting} · richieste di oggi: ${row.today}`, `Under way · ${written} · ${waiting} · requests today: ${row.today}`);
      case 'ready':
        return [
          tr(`Aggiornati · ${written}`, `Up to date · ${written}`),
          row.failed > 0 && tr(`${row.failed} non riusciti: riprovano quando la conversazione cambia`, `${row.failed} failed: tried again when the conversation changes`),
        ].filter(Boolean).join(' · ');
    }
  }

  return (
    <>
      <Heading level={2}>{tr('Riassunti delle conversazioni', 'Conversation summaries')}</Heading>
      <Column gap="xl">
        <Column gap="xs">
          <Text as="p" variant="muted">
            {tr(
              'Il provider può riassumere da solo le conversazioni degli ultimi 90 giorni. I riassunti aiutano l’Assistente a trovare le email giuste e si leggono sopra il messaggio. Le risposte citano sempre le email. La posta certificata è esclusa.',
              'The provider can summarise the conversations of the last 90 days by itself. The summaries help the Assistant find the right emails, and you read them above the message. Answers always quote the emails. Certified mail is left out.',
            )}
          </Text>
          {generator && (
            <Text as="p" variant="muted">
              {tr(
                `Il testo delle conversazioni va a ${generator.service}. Al massimo ${daily} richieste al giorno per account, ciascuna di ${characters.toLocaleString('it')} caratteri: il costo è quello del tuo provider.`,
                `The text of the conversations goes to ${generator.service}. At most ${daily} requests a day for each account, of ${characters.toLocaleString('en')} characters each: the cost is your provider’s.`,
              )}
            </Text>
          )}
        </Column>
        {!generator && <Note tone="info" title={tr('Scegli e salva un provider per accenderli', 'Choose and save a provider to turn them on')} />}
        {error && <Note tone="error" title={error} />}
        {rows.map((row) => {
          const { agreed } = row;
          const changedService = row.state === 'service_changed' && generator;
          return (
            <Column gap="sm" key={row.account_id}>
              <FieldGroup variant="quiet" aria-label={row.account}>
                <FieldRow label={row.account} help={said(row)}>
                  <Switch
                    checked={agreed !== null}
                    disabled={state.busy || (agreed === null && !generator)}
                    onChange={(on) => void configure(row, on && generator ? generator.service : null)}
                  />
                </FieldRow>
                {agreed !== null && !changedService && (
                  <FieldRow label={tr('In pausa', 'Paused')} help={tr('I riassunti pronti restano.', 'The summaries that are ready stay.')}>
                    <Switch
                      aria-label={tr(`Riassunti di ${row.account} in pausa`, `Summaries of ${row.account} paused`)}
                      checked={row.state === 'paused'}
                      disabled={state.busy}
                      onChange={(paused) => void configure(row, agreed, paused)}
                    />
                  </FieldRow>
                )}
              </FieldGroup>
              {changedService && (
                <Note
                  tone="warning"
                  announce={false}
                  title={tr(`Ora il testo andrebbe a ${generator.service}`, `The text would now go to ${generator.service}`)}
                  actions={
                    <Button variant="secondary" disabled={state.busy} onClick={() => void configure(row, generator.service)}>
                      {tr('Continua con questo provider', 'Go on with this provider')}
                    </Button>
                  }
                >
                  {tr(`Avevi scelto ${agreed}.`, `You had chosen ${agreed}.`)}
                </Note>
              )}
              {row.notice && row.state !== 'off' && <Note tone="warning" announce={false} title={backendText(row.notice)} />}
            </Column>
          );
        })}
      </Column>
    </>
  );
}
