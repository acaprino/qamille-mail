// The assistant's page, all of it Sigrid's parts: a `Page` that is one screen (the title at its head, the field at its foot), the
// `Conversation` between them with a welcome and the ready-made requests while it is empty, a `Message` for each turn and a
// `Note` for a failure. The answer's sources are buttons under its text, each opening the mail or the meeting it came from.
import { Fragment, useState } from 'react';
import Button from '../ui/Button';
import Conversation from '../ui/Conversation';
import Empty from '../ui/Empty';
import Icon from '../ui/Icon';
import { Cluster, Column, Heading, Page, Text } from '../ui/Layout';
import Message from '../ui/Message';
import Note from '../ui/Note';
import PromptInput from '../ui/PromptInput';
import Suggestions from '../ui/Suggestions';
import { call, errorText } from '../lib/api';
import { backendText, tr } from '../lib/i18n';
import type { Answer } from '../lib/types';
import type { MeetingHit } from '../lib/meetings';
import { clockTime } from '../lib/meetings';

export type AssistantProps = {
  openMail: (id: number) => void;
  openMeeting?: (source: MeetingHit) => void;
};

export default function Assistant({ openMail, openMeeting }: AssistantProps) {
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
    <Page
      fit
      header={
        <Column gap="xs">
          <Text variant="kicker">{tr('Un piccolo aiuto, quando serve', 'A little help, when you need it')}</Text>
          <Heading level={1} size="page">
            {tr('Il tuo assistente', 'Your assistant')}
          </Heading>
          <Text as="p" variant="soft">
            {tr(
              'Trova un dettaglio. Riprendi una conversazione. Pianifica il prossimo passo.',
              'Find a detail. Catch up on a conversation. Plan your next step.',
            )}
          </Text>
        </Column>
      }
      footer={
        <PromptInput
          label={tr('Chiedi al tuo assistente', 'Ask your assistant')}
          placeholder={tr('Chiedi qualcosa sulla tua posta…', 'Ask about your mail…')}
          value={question}
          onValueChange={setQuestion}
          onSubmit={(text) => void ask(text)}
          busy={busy}
        />
      }
    >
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
                      <Button key={j} variant="secondary" onClick={() => openMail(source.email_id)}>
                        <Icon name="mail" size={14} />
                        {source.passage.slice(0, 65)}…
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
    </Page>
  );
}
