import { createContext, useContext, useRef, useState } from 'react';
import Button from '../ui/Button';
import Chat, { type ChatMessage } from '../ui/Chat';
import { Dock, type DockApi, type DockPanelProps, type DockTabParams } from '../ui/Dock';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { Cell, Column, Heading, Page } from '../ui/Layout';
import Menu, { type MenuItem } from '../ui/Menu';
import { call, errorText } from '../lib/api';
import { backendText, tr } from '../lib/i18n';
import type { Answer, SearchHit } from '../lib/types';
import type { MeetingHit } from '../lib/meetings';
import { clockTime } from '../lib/meetings';
import { withoutPictures } from '../lib/remote-images';
import AssistantResult, { type AssistantResultTab } from './AssistantResult';

export type AssistantProps = {
  dark: boolean;
  notify: (message: string, error?: boolean) => void;
  openMeeting?: (source: MeetingHit) => void;
};

function mailTab(emailId: number, subject?: string): AssistantResultTab {
  return {
    kind: 'mail', id: `mail-${emailId}`, emailId, icon: 'mail',
    title: subject?.trim() || tr('(Senza oggetto)', '(No subject)'),
  };
}

function attachmentTab(emailId: number, file: { id: number; name: string }): AssistantResultTab {
  return { kind: 'attachment', id: `attachment-${emailId}-${file.id}`, attachmentId: file.id, emailId, title: file.name, icon: 'attach' };
}

/** What the panels of the dock share with the page: its look, its notices and the way to open a result. */
type AssistantPanels = Pick<AssistantProps, 'dark' | 'notify' | 'openMeeting'> & {
  open: (tab: AssistantResultTab) => void;
  conversation: ReturnType<typeof useAssistantConversation>;
};
const Panels = createContext<AssistantPanels | null>(null);
function usePanels(): AssistantPanels {
  const panels = useContext(Panels);
  if (!panels) throw new Error('An assistant panel outside its dock');
  return panels;
}

/** The conversation: the one panel that cannot be closed. */
function ChatPanel(_: DockPanelProps<DockTabParams>) {
  const { open, openMeeting } = usePanels();
  return (
    <AssistantChat
      openMeeting={openMeeting}
      openSource={(source) => open(source.attachment ? attachmentTab(source.email_id, source.attachment) : mailTab(source.email_id, source.subject))}
    />
  );
}

/** A message or an attachment an answer pointed at, in a tab of its own. */
function ResultPanel({ params, api }: DockPanelProps<AssistantResultTab & DockTabParams>) {
  const { dark, notify, open } = usePanels();
  return (
    <AssistantResult
      tab={params}
      dark={dark}
      notify={notify}
      openMail={(email) => open(mailTab(email.id, email.subject))}
      openAttachment={(emailId, file) => open(attachmentTab(emailId, file))}
      close={() => api.close()}
    />
  );
}

const PANELS = { chat: ChatPanel, result: ResultPanel };

/** The dock as it starts: the conversation alone. */
function startLayout(dock: DockApi) {
  dock.addPanel({ id: 'chat', title: 'Chat', component: 'chat', params: { icon: 'ai', closable: false } });
}

export default function Assistant({ dark, notify, openMeeting }: AssistantProps) {
  const dock = useRef<DockApi | null>(null);
  const conversation = useAssistantConversation();
  // A result already open comes to the front; a new one opens as a tab of the group in use.
  function open(tab: AssistantResultTab) {
    const ready = dock.current;
    if (!ready) return;
    const panel = ready.getPanel(tab.id);
    if (panel) panel.api.setActive();
    else ready.addPanel({ id: tab.id, title: tab.title, component: 'result', params: { ...tab } });
  }
  // The panels read the page as it is now (its scheme, its notices), not as it was when the dock was made.
  const shared: AssistantPanels = { dark, notify, openMeeting, open, conversation };

  return (
    <Page fit header={<Heading level={1} size="page">{tr('Assistente', 'Assistant')}</Heading>}>
      <Cell grow>
        <Panels.Provider value={shared}>
          <Dock
            label={tr('Schede dell’assistente', 'Assistant tabs')}
            components={PANELS}
            defaultLayout={startLayout}
            groupActions={['float', 'maximize']}
            onReady={(ready: DockApi) => {
              dock.current = ready;
            }}
          />
        </Panels.Provider>
      </Cell>
    </Page>
  );
}

function useAssistantConversation() {
  type Turn = { id: string; question: string; answer?: Answer; error?: string; stopped?: boolean };
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const nextId = useRef(0);
  /** The turn being answered: a late answer to one that was stopped is not this one's. */
  const requesting = useRef<Turn | null>(null);

  async function ask(question: string, retryId?: string) {
    if (!question.trim() || requesting.current) return;
    const turn: Turn = { id: retryId ?? String(++nextId.current), question };
    requesting.current = turn;
    setBusy(true);
    setTurns((current) => retryId ? [...current.slice(0, -1), turn] : [...current, turn]);
    let result: Turn;
    try {
      const previous = retryId ? turns.slice(0, -1) : turns;
      const history = previous.flatMap((item) => item.answer ? [{ question: item.question, answer: item.answer.text }] : []).slice(-4);
      result = { ...turn, answer: await call<Answer>('ask_assistant', { question, history }) };
    } catch (error) {
      result = { ...turn, error: errorText(error) };
    }
    if (requesting.current === turn) finish(result);
  }

  function finish(result: Turn) {
    requesting.current = null;
    setTurns((current) => current.map((item) => item.id === result.id ? result : item));
    setBusy(false);
  }

  function stop() {
    if (requesting.current) finish({ ...requesting.current, stopped: true });
  }

  return { draft, setDraft, busy, turns, ask, stop };
}

function AssistantChat({ openSource, openMeeting }: {
  openSource: (source: SearchHit) => void;
  openMeeting?: AssistantProps['openMeeting'];
}) {
  const { conversation: { draft, setDraft, busy, turns, ask, stop } } = usePanels();
  const messages = turns.flatMap<ChatMessage>((turn) => [
    { id: turn.id, from: 'user', text: turn.question },
    {
      id: `answer-${turn.id}`,
      from: 'assistant',
      text: turn.answer
        ? withoutPictures([backendText(turn.answer.text), partial(turn.answer)].filter(Boolean).join('\n\n'))
        : turn.stopped
          ? tr('Interrotto', 'Stopped')
          : turn.error === undefined ? tr('Sto leggendo i messaggi pertinenti…', 'Reading the relevant messages…') : '',
      error: turn.error,
    },
  ]);
  const sources = turns.flatMap((turn) => {
    const entry = (group: string, name = (label: string) => label) => (source: SearchHit, index: number): MenuItem => ({
      value: `${group}-${index}`,
      group,
      label: name(source.attachment?.name || source.subject || excerpt(source.passage) || tr('Apri email', 'Open email')),
      icon: source.attachment ? 'clip' : 'mail',
      onSelect: () => openSource(source),
    });
    const items: MenuItem[] = [
      ...(turn.answer?.sources ?? []).map(entry('source')),
      ...(turn.answer?.around ?? []).map(entry('around', (label) => tr(`Stessa conversazione: ${label}`, `Same conversation: ${label}`))),
      ...(turn.answer?.left_out ?? []).map(entry('left-out', (label) => tr(`Non letta: ${label}`, `Not read: ${label}`))),
    ];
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
    { id: 'today', label: tr('Che cosa ho oggi?', 'What do I have today?') },
    { id: 'invoices', label: tr('Quali fatture ho ricevuto?', 'Which invoices did I receive?') },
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
        onStop={stop}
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

/** What an answer does not say of the mail that it could not look at. */
function partial({ coverage }: Answer) {
  if (!coverage || coverage.words >= coverage.messages) return '';
  const missing = coverage.messages - coverage.words;
  return tr(
    `Il testo di ${missing} messaggi su ${coverage.messages} non è su questo computer: la risposta può essere incompleta.`,
    `The text of ${missing} of ${coverage.messages} messages is not on this computer: the answer may be incomplete.`,
  );
}

function excerpt(text: string) {
  return text.length > 65 ? `${text.slice(0, 65)}…` : text;
}
