import CopyButton from '../ui/CopyButton';
import { Cell, Cluster, ScrollArea, Text } from '../ui/Layout';
import { tr } from '../lib/i18n';
import { displayName, mailboxAddress, type PersonIndex } from '../lib/people';

export function Address({ address, name, label }: { address: string; name?: string; label?: string }) {
  if (!address) return null;
  return (
    <Cluster gap="xs" wrap={false}>
      {label && <Text variant="strong">{label}</Text>}
      <Cell>
        <Text variant="note" pre title={name}>{address}</Text>
      </Cell>
      <CopyButton value={address} label={`${tr('Copia', 'Copy')} ${address}`} size="icon-xs" />
    </Cluster>
  );
}

function RecipientLine({ label, addresses, index }: {
  label: string;
  addresses: string[];
  index: PersonIndex;
}) {
  const people = addresses.map((raw) => ({ raw, address: mailboxAddress(raw) })).filter(({ address }) => address);
  if (!people.length) return null;
  return (
    <Cluster role="group" aria-label={label} gap="sm">
      {people.map(({ raw, address }, i) => (
        <Address key={`${i}:${address}`} label={i === 0 ? label : undefined} address={address} name={displayName(index, raw)} />
      ))}
    </Cluster>
  );
}

export default function Recipients({ to, cc, index }: { to: string[]; cc: string[]; index: PersonIndex }) {
  const rows = (
    <>
      <RecipientLine label={tr('A', 'To')} addresses={to} index={index} />
      <RecipientLine label="Cc" addresses={cc} index={index} />
    </>
  );
  return to.length + cc.length > 4
    ? <ScrollArea bounded aria-label={tr('Tutti i destinatari', 'All recipients')}>{rows}</ScrollArea>
    : rows;
}
