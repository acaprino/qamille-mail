// The automatic summary of the conversation of the open message, closed until asked for. It is there only for the accounts
// whose owner turned the summaries on (SummarySettings.tsx), and each line opens the messages it comes from.
import { listen } from '@tauri-apps/api/event';
import { useEffect, useState } from 'react';
import Button from '../ui/Button';
import { Disclosure } from '../ui/Field';
import { Cluster, Column, Text } from '../ui/Layout';
import { call, desktop } from '../lib/api';
import { tr } from '../lib/i18n';
import { shortDate } from '../lib/regional';
import type { AppEvent, ConversationSummary as Summary } from '../lib/types';

export default function ConversationSummary({ emailId, open }: { emailId: number; open: (id: number) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  useEffect(() => {
    let current = true;
    let asked = 0;
    const stops: (() => void)[] = [];
    const read = () => {
      const request = ++asked;
      const show = (found: Summary | null) => current && request === asked && setSummary(found);
      // The message is what the person opened: without its summary nothing is missing.
      call<Summary | null>('conversation_summary', { id: emailId }).then(show, () => show(null));
    };
    const follow = (name: string, touches: (payload: unknown) => boolean) =>
      listen(name, (event) => touches(event.payload) && read())
        .then((stop) => (current ? void stops.push(stop) : stop()))
        .catch(() => {});
    read();
    if (desktop) {
      // Written or turned off, or a message it comes from is gone: a summary that no longer holds goes away while it is read.
      void follow('summaries-changed', () => true);
      void follow('app-event', (event) => (event as AppEvent | null)?.kind === 'email-changed');
    }
    return () => {
      current = false;
      stops.forEach((stop) => stop());
    };
  }, [emailId]);
  if (!summary) return null;
  return (
    <Disclosure label={tr('Riassunto della conversazione', 'Conversation summary')}>
      <Column gap="md">
        <Text as="p" variant="note">
          {tr('Scritto dall’IA: controlla sulle email da cui viene.', 'Written by AI: check it against the emails it comes from.')}
        </Text>
        {summary.lines.map((line, index) => (
          <Column gap="xs" key={index}>
            <Text as="p" selectable>{line.text}</Text>
            <Cluster gap="sm">
              {line.messages.map((message) => (
                <Button
                  key={message.id}
                  variant="text"
                  aria-current={message.id === emailId || undefined}
                  onClick={() => open(message.id)}
                >
                  {message.from_name} · {shortDate(message.date)}
                </Button>
              ))}
            </Cluster>
          </Column>
        ))}
      </Column>
    </Disclosure>
  );
}
