// What the provider certified of the open message (PEC): its kind, the certified time and, on a sent message, the state of
// each recipient. It says what the provider wrote: the signature of the provider is not verified, so nothing here says so.
import Badge from '../ui/Badge';
import { Disclosure } from '../ui/Field';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Cluster, Column, Text } from '../ui/Layout';
import Note from '../ui/Note';
import { fullDate } from '../lib/api';
import { tr } from '../lib/i18n';
import { pecLabel, pecProblem, recipientLabel } from '../lib/pec';
import type { PecInfo } from '../lib/types';

/** Up to this many recipients their list starts open. */
const OPEN_LIST = 5;

export default function PecStatus({ pec }: { pec: PecInfo }) {
  const label = pecLabel(pec);
  if (!label) return null;
  if (pec.kind === 'anomaly')
    return (
      <Note tone="warning" announce={false} title={tr('Messaggio non certificato', 'Message not certified')}>
        {tr(
          'Arriva da una casella di posta ordinaria: il gestore non garantisce né il mittente né il contenuto.',
          'It comes from an ordinary mailbox: the provider vouches for neither the sender nor the content.',
        )}
      </Note>
    );
  const when = pec.at > 0 ? fullDate(pec.at) : '';
  return (
    <Column gap="xs">
      <Cluster gap="xs">
        <Badge variant="secondary" tone={label.tone}>{label.text}</Badge>
        {when && (
          <Text variant="note">
            {pec.kind === 'certified'
              ? tr(`Accettata dal gestore del mittente il ${when}`, `Accepted by the sender’s provider on ${when}`)
              : pec.kind === 'sent'
                ? tr(`Accettata dal gestore il ${when}`, `Accepted by the provider on ${when}`)
                : when}
          </Text>
        )}
      </Cluster>
      {pec.error && (
        <Note tone="error" announce={false} title={tr('Il gestore ha segnalato un problema', 'The provider reported a problem')}>
          {pecProblem(pec.error)}
        </Note>
      )}
      {pec.kind === 'sent' && pec.recipients.length > 0 && (
        <Disclosure label={tr('Stato per destinatario', 'Status by recipient')} summary={String(pec.recipients.length)} defaultOpen={pec.recipients.length <= OPEN_LIST}>
          <ItemList aria-label={tr('Stato per destinatario', 'Status by recipient')}>
            {pec.recipients.map((recipient) => {
              const state = recipientLabel(recipient.state);
              return (
                <ItemRow
                  key={recipient.address}
                  plain
                  title={recipient.address}
                  description={recipient.at > 0 ? fullDate(recipient.at) : undefined}
                  end={<Badge variant="secondary" tone={state.tone}>{state.text}</Badge>}
                />
              );
            })}
          </ItemList>
        </Disclosure>
      )}
    </Column>
  );
}
