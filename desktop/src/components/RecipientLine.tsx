import Avatar, { AvatarGroup } from '../ui/Avatar';
import CopyButton from '../ui/CopyButton';
import { Cell, Cluster, ScrollArea, Text } from '../ui/Layout';
import { tr } from '../lib/i18n';
import { displayName, mailboxAddress, type PersonIndex } from '../lib/people';

export function Address({ address, name }: { address: string; name?: string }) {
  if (!address) return null;
  return (
    <Cluster gap="xs" wrap={false}>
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
  const people = addresses.map((raw) => ({ name: displayName(index, raw), address: mailboxAddress(raw) })).filter(({ address }) => address);
  if (!people.length) return null;
  return (
    <Cluster role="group" aria-label={label} gap="sm">
      <Cluster gap="xs" wrap={false}>
        <Text variant="strong">{label}</Text>
        {people.length === 1 ? <Avatar name={people[0].name} size="xs" decorative />
          : <AvatarGroup items={people} size="xs" max={3} label={tr(`${people.length} destinatari in ${label}`, `${people.length} recipients in ${label}`)} />}
      </Cluster>
      {people.map(({ name, address }, i) => (
        <Address key={`${i}:${address}`} address={address} name={name} />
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
