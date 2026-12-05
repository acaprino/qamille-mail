import { useId, useRef, useState } from 'react';
import Button from '../ui/Button';
import Chat, { type ChatMessage } from '../ui/Chat';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { Cell, Column, Heading, Page } from '../ui/Layout';
import Menu, { type MenuItem } from '../ui/Menu';
import { Workspace, activateWorkspaceTab, addWorkspaceTab, closeWorkspaceTab, emptyWorkspace, findWorkspaceTab, type WorkspaceNode } from '../ui/Workspace';
import { call, errorText } from '../lib/api';
import { backendText, tr } from '../lib/i18n';
import { tick } from '../lib/tick';
import type { Answer, SearchHit } from '../lib/types';
import type { MeetingHit } from '../lib/meetings';
import { clockTime } from '../lib/meetings';
import AssistantResult, { type AssistantResultTab } from './AssistantResult';

export type AssistantProps = {
  dark: boolean;
  notify: (message: string, error?: boolean) => void;
  openMeeting?: (source: MeetingHit) => void;
};

const chat = { id: 'chat', title: 'Chat', kind: 'chat', icon: 'ai', closable: false } as const;
type AssistantTab = typeof chat | AssistantResultTab;

function mailTab(emailId: number, subject?: string): AssistantResultTab {
  return {
    kind: 'mail', id: `mail-${emailId}`, emailId, icon: 'mail',
    title: subject?.trim() || tr('(Senza oggetto)', '(No subject)'),
  };
}

function attachmentTab(emailId: number, file: { id: number; name: string }): AssistantResultTab {
  return { kind: 'attachment', id: `attachment-${emailId}-${file.id}`, attachmentId: file.id, emailId, title: file.name, icon: 'attach' };
}

export default function Assistant({ dark, notify, openMeeting }: AssistantProps) {
  const [tree, setTree] = useState<WorkspaceNode<AssistantTab>>(
    () => addWorkspaceTab(emptyWorkspace<AssistantTab>(), 'main', chat),
  );
  // The tab to focus is looked for inside this page's workspace only, as the ref did.
  const rootId = useId();
  const focusRequested = useRef<string | null>(null);

  function openTab(tab: AssistantResultTab, groupId: string) {
    setTree((current) => findWorkspaceTab(current, tab.id)
      ? activateWorkspaceTab(current, tab.id)
      : addWorkspaceTab(current, groupId, tab));
    focusRequested.current = tab.id;
    void tick().then(() => {
      if (focusRequested.current !== tab.id) return;
      focusRequested.current = null;
      document.getElementById(rootId)?.querySelector<HTMLButtonElement>(`[role=tab][data-tab-id="${tab.id}"]`)?.focus();
    });
  }

  return (
    <Page fit header={<Heading level={1} size="page">{tr('Assistente', 'Assistant')}</Heading>}>
      <Cell grow id={rootId}>
        <Workspace
          label={tr('Schede dell’assistente', 'Assistant tabs')}
          tree={tree}
          onChange={setTree}
          renderTab={(tab, { groupId }) => tab.kind === 'chat' ? (
            <AssistantChat
              openMeeting={openMeeting}
              openSource={(source) => openTab(
                source.attachment ? attachmentTab(source.email_id, source.attachment) : mailTab(source.email_id, source.subject),
                groupId,
              )}
            />
          ) : (
            <AssistantResult
              tab={tab}
              dark={dark}
              notify={notify}
              openMail={(email) => openTab(mailTab(email.id, email.subject), groupId)}
              openAttachment={(emailId, file) => openTab(attachmentTab(emailId, file), groupId)}
              close={() => setTree((current) => closeWorkspaceTab(current, tab.id))}
            />
          )}
        />
      </Cell>
    </Page>
  );
}

function AssistantChat({ openSource, openMeeting }: {
  openSource: (source: SearchHit) => void;
  openMeeting?: AssistantProps['openMeeting'];
}) {
  type Turn = { id: string; question: string; answer?: Answer; error?: string };
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const nextId = useRef(0);
  const requesting = useRef(false);

  async function ask(question: string, retryId?: string) {
    if (!question.trim() || requesting.current) return;
    requesting.current = true;
    const turn = { id: retryId ?? String(++nextId.current), question };
    setBusy(true);
    setTurns((current) => retryId ? [...current.slice(0, -1), turn] : [...current, turn]);
    let result: Turn;
    try {
      result = { ...turn, answer: await call<Answer>('ask_assistant', { question }) };
    } catch (error) {
      result = { ...turn, error: errorText(error) };
    }
    setTurns((current) => current.map((item) => item.id === turn.id ? result : item));
    requesting.current = false;
    setBusy(false);
  }

  const messages = turns.flatMap<ChatMessage>((turn) => [
    { id: turn.id, from: 'user', text: turn.question },
    {
      id: `answer-${turn.id}`,
      from: 'assistant',
      text: turn.answer
        ? backendText(turn.answer.text)
        : turn.error === undefined ? tr('Sto leggendo i messaggi pertinenti…', 'Reading the relevant messages…') : '',
      error: turn.error,
    },
  ]);
  const sources = turns.flatMap((turn) => {
    const items: MenuItem[] = turn.answer?.sources.map((source, index) => ({
      value: `source-${index}`,
      label: source.attachment?.name || source.subject || excerpt(source.passage) || tr('Apri email', 'Open email'),
      icon: source.attachment ? 'clip' : 'mail',
      onSelect: () => openSource(source),
    })) ?? [];
    if (openMeeting) {
      for (const [index, source] of (turn.answer?.meeting_sources ?? []).entries()) {
        items.push({
          value: `meeting-${index}`,
          group: 'meetings',
          label: source.at_ms == null ? source.title : `${source.title} · ${clockTime(source.at_ms)}`,
          icon: 'mic',
          onSelect: () => openMeeting(source),
        });
      }
    }
    return items.length ? [{ value: turn.id, label: excerpt(turn.question), items }] : [];
  });
  const sourceLabel = tr('Fonti delle risposte', 'Answer sources');
  const suggestions = [
    { id: 'attention', label: tr('Che cosa richiede la mia attenzione?', 'What needs my attention?') },
    { id: 'q4', label: tr('Riassumi la proposta del Q4', 'Summarize the Q4 proposal') },
    { id: 'meetings', label: tr('Quali meeting ho in programma?', 'What meetings are coming up?') },
  ];

  return (
    <Column fill width="page" pad="sm">
      <Chat
        label={tr('Conversazione con l’assistente', 'Conversation with the assistant')}
        messages={messages}
        onSend={(text) => void ask(text)}
        onRetry={(message) => {
          const turn = turns.find(({ id }) => message.id === `answer-${id}`);
          if (turn) void ask(turn.question, turn === turns.at(-1) ? turn.id : undefined);
        }}
        busy={busy}
        draft={draft}
        onDraftChange={setDraft}
        placeholder={tr('Chiedi qualcosa sulla tua posta…', 'Ask about your mail…')}
        suggestions={turns.length === 0 ? suggestions : undefined}
        tools={sources.length > 0 && (
          <Menu
            label={sourceLabel}
            trigger={
              <Button variant="text" aria-label={sourceLabel}>
                <Icon name="clip" size={16} />
                {tr('Fonti', 'Sources')}
              </Button>
            }
            items={sources.length === 1 ? sources[0].items : sources}
          />
        )}
        empty={
          <Empty
            fill
            icon={<Icon name="spark" size={36} />}
            title={tr('Che cosa vuoi trovare?', 'What would you like to find?')}
            description={tr(
              'Chiedi dei tuoi messaggi, dei prossimi eventi o degli appunti dei meeting.',
              'Ask about your messages, upcoming events or meeting notes.',
            )}
          />
        }
      />
    </Column>
  );
}

function excerpt(text: string) {
  return text.length > 65 ? `${text.slice(0, 65)}…` : text;
}
