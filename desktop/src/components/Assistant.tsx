import { Fragment, useRef, useState } from 'react';
import Button from '../ui/Button';
import Conversation from '../ui/Conversation';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { Cluster, Column, Heading, Page, Text } from '../ui/Layout';
import Message from '../ui/Message';
import Note from '../ui/Note';
import PromptInput from '../ui/PromptInput';
import Suggestions from '../ui/Suggestions';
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
  const root = useRef<HTMLDivElement>(null);
  const focusRequested = useRef<string | null>(null);

  function openTab(tab: AssistantResultTab, groupId: string) {
    setTree((current) => findWorkspaceTab(current, tab.id)
      ? activateWorkspaceTab(current, tab.id)
      : addWorkspaceTab(current, groupId, tab));
    focusRequested.current = tab.id;
    void tick().then(() => {
      if (focusRequested.current !== tab.id) return;
      focusRequested.current = null;
      root.current?.querySelector<HTMLButtonElement>(`[role=tab][data-tab-id="${tab.id}"]`)?.focus();
    });
  }

  return (
    <Page fit header={<Heading level={1} size="page">{tr('Assistente', 'Assistant')}</Heading>}>
      <div ref={root} className="min-h-0 flex-1">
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
      </div>
    </Page>
  );
}

function AssistantChat({ openSource, openMeeting }: {
  openSource: (source: SearchHit) => void;
  openMeeting?: AssistantProps['openMeeting'];
}) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<{ question: string; answer: Answer }[]>([]);
  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setQuestion('');
    setBusy(true);
    setError('');
    try {
      const answer = await call<Answer>('ask_assistant', { question: q });
      setMessages((list) => [...list, { question: q, answer }]);
    } catch (e) {
      setError(errorText(e));
      setQuestion(q);
    } finally {
      setBusy(false);
    }
  }
  const suggestions = [
    { id: 'attention', label: tr('Che cosa richiede la mia attenzione?', 'What needs my attention?') },
    { id: 'q4', label: tr('Riassumi la proposta del Q4', 'Summarize the Q4 proposal') },
    { id: 'meetings', label: tr('Quali meeting ho in programma?', 'What meetings are coming up?') },
  ];

  return (
    <Column fill gap="md" pad="sm">
      <Conversation
        label={tr('Conversazione con l’assistente', 'Conversation with the assistant')}
        busy={busy}
        empty={
          <Empty
            fill
            icon={<Icon name="spark" size={36} />}
            title={tr('Che cosa vuoi trovare?', 'What would you like to find?')}
            description={tr(
              'Chiedi dei tuoi messaggi, dei prossimi eventi o degli appunti dei meeting.',
              'Ask about your messages, upcoming events or meeting notes.',
            )}
            action={<Suggestions items={suggestions} disabled={busy} onSelect={(item) => void ask(item.label)} />}
          />
        }
      >
        {messages.map((message, i) => (
          <Fragment key={i}>
            <Message from="user">{message.question}</Message>
            <Message from="assistant">
              <Column gap="sm">
                <Text as="p">{backendText(message.answer.text)}</Text>
                {message.answer.sources.length > 0 && (
                  <Cluster gap="sm">
                    {message.answer.sources.map((source, j) => (
                      <Button key={`${source.email_id}:${source.attachment?.id ?? 'mail'}:${j}`} variant="secondary" onClick={() => openSource(source)}>
                        <Icon name={source.attachment ? 'clip' : 'mail'} size={14} />
                        {source.attachment?.name || source.subject || (source.passage.length > 65 ? `${source.passage.slice(0, 65)}…` : source.passage) || tr('Apri email', 'Open email')}
                      </Button>
                    ))}
                  </Cluster>
                )}
                {!!message.answer.meeting_sources?.length && (
                  <Cluster gap="sm">
                    {message.answer.meeting_sources.map((source, j) => (
                      <Button key={j} variant="secondary" onClick={() => openMeeting?.(source)}>
                        <Icon name="mic" size={14} />
                        {source.title}
                        {source.at_ms !== null ? ` · ${clockTime(source.at_ms)}` : ''}: {source.text.slice(0, 65)}…
                      </Button>
                    ))}
                  </Cluster>
                )}
              </Column>
            </Message>
          </Fragment>
        ))}
        {busy && (
          <Text as="p" variant="muted">
            {tr('Sto leggendo i messaggi pertinenti…', 'Reading the relevant messages…')}
          </Text>
        )}
        {/* A ternary, not `error &&`: an empty string is a child, and the welcome shows only while there is none. */}
        {error ? <Note tone="error" title={error} /> : null}
      </Conversation>
      <PromptInput
        label={tr('Chiedi al tuo assistente', 'Ask your assistant')}
        placeholder={tr('Chiedi qualcosa sulla tua posta…', 'Ask about your mail…')}
        value={question}
        onValueChange={setQuestion}
        onSubmit={(text) => void ask(text)}
        busy={busy}
      />
    </Column>
  );
}
