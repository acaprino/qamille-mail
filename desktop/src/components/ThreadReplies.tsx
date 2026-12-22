import { useState } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Column, Text } from '../ui/Layout';
import { notify } from '../ui/Toaster';
import { errorText, fullDate } from '../lib/api';
import { conversationOf, repliesLeft, repliesOf, threadState } from '../lib/groups';
import { fixedBackendText, tr } from '../lib/i18n';
import type { PersonIndex } from '../lib/people';
import { rowDate } from '../lib/regional';
import { useStore } from '../lib/store';
import { answerTarget, visibleReplies } from '../lib/thread-tree';
import type { ConversationReply, EmailSummary } from '../lib/types';

export type ThreadRepliesProps = {
  row: EmailSummary;
  index: PersonIndex;
  self: Set<string>;
  selectedId: number | null;
  /** The one row of the list that takes the Tab key; the arrow keys move between the rest. */
  tabId: number | null;
  open: (id: number) => void;
  more: (offset: number) => Promise<ConversationReply[]>;
};

// The fold button keeps one name; what the next press does, how many replies it hides and
// whether one of them is unread travel in its description (and its tooltip), never in color alone.
function foldTip(item: { folded: boolean; hidden: number; unreadHidden: boolean }) {
  if (!item.folded) return tr('Nascondi le risposte a questo messaggio', 'Hide the replies to this message');
  const shown = tr(`Mostra le ${item.hidden} risposte nascoste`, `Show the ${item.hidden} hidden replies`);
  return item.unreadHidden ? `${shown}${tr(', con messaggi non letti', ', with unread messages')}` : shown;
}
// Names of everyone it was sent to, at most twelve, for the tooltip.
function tip(names: string[], rest: number) {
  return rest > 0 ? `${names.join(', ')}, ${tr(`e altri ${rest}`, `and ${rest} more`)}` : names.join(', ');
}

export default function ThreadReplies({ row, index, self, selectedId, tabId, open, more }: ThreadRepliesProps) {
  useStore(threadState);
  const key = conversationOf(row);
  const all = repliesOf(row);
  const rows = visibleReplies(all, threadState.folded[key] ?? []);
  const left = repliesLeft(row);
  const [loading, setLoading] = useState(false);
  const you = tr('te', 'you');

  function toggleFold(id: number) {
    const folded = threadState.folded[key] ?? [];
    threadState.folded[key] = folded.includes(id) ? folded.filter((value) => value !== id) : [...folded, id];
  }
  async function showMore() {
    if (loading) return;
    setLoading(true);
    try {
      const next = await more(repliesOf(row).length);
      threadState.more[key] = [...(threadState.more[key] ?? []), ...next];
    } catch (error) {
      // Nothing was added, and the notice says why: the button stays for another try.
      notify(`${tr('Le altre risposte non si possono leggere', 'The other replies could not be read')}: ${errorText(error)}`, true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Column gap="xs" data-conversation={key}>
      <ItemList currentMark="ink" aria-label={tr('Risposte in questa conversazione', 'Replies in this conversation')}>
        {rows.map((item) => {
          const reply = item.reply;
          const target = answerTarget(reply, all, row.from_addr, index, self, you);
          const tab = tabId === reply.id ? 0 : -1;
          const foldLabel = foldTip(item);
          return (
            <ItemRow
              key={reply.id}
              data-reply-id={String(reply.id)}
              data-current-reply={selectedId === reply.id ? '' : undefined}
              data-unread-reply={!reply.read ? '' : undefined}
              current={selectedId === reply.id}
              unread={!reply.read}
              title={
                <span ref={(node) => {
                  const opener = node?.closest<HTMLButtonElement>('button:is([data-slot=item-row-button], [data-slot=item-row])');
                  if (opener) {
                    opener.tabIndex = tab;
                    opener.dataset.replyOpen = '';
                  }
                }} data-reply-sender="">
                  <Text srOnly>{tr('Apri', 'Open')} </Text>
                  {reply.from_name || reply.from_addr}
                </span>
              }
              description={<>
                {target && (
                  <Text variant={target.you ? 'strong' : 'muted'} title={tip(target.names, target.rest)} data-reply-recipient="">
                    {tr('a', 'to')} {target.name}{target.more > 0 && <> <span data-reply-extra-recipients="">+{target.more}</span></>}
                  </Text>
                )}
                {target && reply.snippet ? ' · ' : ''}{fixedBackendText(reply.snippet)}
              </>}
              meta={<time title={fullDate(reply.date)}>{rowDate(reply.date)}</time>}
              onClick={() => open(reply.id)}
              actions={item.hasChildren ? (
                <Button
                  data-reply-fold=""
                  variant={item.folded ? 'text' : 'icon'}
                  tabIndex={tab}
                  aria-expanded={!item.folded}
                  aria-label={tr('Risposte a questo messaggio', 'Replies to this message')}
                  aria-description={foldLabel}
                  tip={foldLabel}
                  onClick={() => toggleFold(reply.id)}
                >
                  <Icon name={item.folded ? 'down' : 'up'} size={14} />
                  {item.folded && <Text variant="caption">{item.hidden}</Text>}
                </Button>
              ) : undefined}
            />
          );
        })}
      </ItemList>
      {left > 0 && (
        <Button data-reply-more="" variant="text" loading={loading} onClick={() => void showMore()}>
          {left === 1
            ? tr('Mostra un’altra risposta', 'Show 1 more reply')
            : tr(`Mostra altre ${left} risposte`, `Show ${left} more replies`)}
        </Button>
      )}
    </Column>
  );
}
