import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import { ItemList, ItemRow } from '../../ui/ItemList';
import { Card, Cluster, Column, Heading, Text } from '../../ui/Layout';
import Icon from '../../ui/Icon';
import { bookLabel, tr } from '../../lib/i18n';
import type { DuplicateView } from '../../lib/types';

export type DuplicatesPanelProps = {
  groups: DuplicateView[];
  busy: boolean;
  same: (group: DuplicateView) => void;
  different: (group: DuplicateView) => void;
  merge: (group: DuplicateView) => void;
  close: () => void;
};

export default function DuplicatesPanel({
  groups,
  busy,
  same,
  different,
  merge,
  close,
}: DuplicatesPanelProps) {
  return (
    <Column as="section" aria-label={tr('Duplicati', 'Duplicates')}>
      <Cluster justify="between">
        <Heading level={2} size="small">{tr('Potenziali duplicati', 'Possible duplicates')}</Heading>
        <Button
          variant="icon"
          aria-label={tr('Chiudi duplicati', 'Close duplicates')}
          tip={tr('Chiudi', 'Close')}
          onClick={close}
        >
          <Icon name="close" size={16} />
        </Button>
      </Cluster>
      {!groups.length && (
        <Text variant="muted">{tr('Nessun duplicato da rivedere.', 'No duplicates to review.')}</Text>
      )}
      {groups.map((group) => (
        <Card key={group.id} as="article">
          <ItemList aria-label={tr('Contatti da confrontare', 'Contacts to compare')} divided>
            {group.members.map((member) => (
              <ItemRow
                key={member.key}
                plain
                title={member.fields.name || member.fields.emails[0]?.value || '—'}
                description={member.fields.emails.map((email) => email.value).join(', ')}
                end={<Badge variant="secondary">{bookLabel(member.label)}</Badge>}
              />
            ))}
          </ItemList>
          <Cluster>
            <Button variant="secondary" disabled={busy} onClick={() => same(group)}>
              {tr('Stessa persona', 'Same person')}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => different(group)}>
              {tr('Persone diverse', 'Different people')}
            </Button>
            {/* The action that goes on to a dialog closes the row, as in a dialog's own buttons. */}
            <Button variant="primary" disabled={busy} onClick={() => merge(group)}>
              {tr('Unisci…', 'Merge…')}
            </Button>
          </Cluster>
        </Card>
      ))}
    </Column>
  );
}
