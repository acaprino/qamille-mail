// A state of the meeting detail that has something to say and, at most, a thing to do: the
// recording was interrupted, there is no transcript yet (and why), the transcript came out empty.
// It is Sigrid's Empty: a title (a heading, so the page keeps its outline), the words (`text`), a Note for a `message`
// (information, or an error for a failure), whatever else the state draws (`children`) and a quiet line (`note`), then
// the buttons (`actions`). The progress of a job is the same card with a bar in it (MeetingProgress).
import type { ReactNode } from 'react';
import { useAppear } from '../../ui/motion';
import Empty from '../../ui/Empty';
import { Cluster, Column, Heading, Text } from '../../ui/Layout';
import Note from '../../ui/Note';

export type MeetingNoticeProps = {
  title: string;
  text?: string;
  message?: string;
  tone?: 'info' | 'danger';
  note?: string;
  children?: ReactNode;
  actions?: ReactNode;
};

export default function MeetingNotice({ title, text, message, tone = 'info', note, children, actions }: MeetingNoticeProps) {
  const appear = useAppear();
  const hasWords = Boolean(text || message || note || children);
  return (
    <Empty
      ref={appear}
      fill
      title={
        <Heading level={3} size="small">
          {title}
        </Heading>
      }
      description={
        hasWords ? (
          <Column gap="md" align="center">
            {text && (
              <Text as="p" variant="soft">
                {text}
              </Text>
            )}
            {message && <Note tone={tone === 'danger' ? 'error' : 'info'} title={message} />}
            {children}
            {note && (
              <Text as="p" variant="note">
                {note}
              </Text>
            )}
          </Column>
        ) : undefined
      }
      action={actions ? <Cluster gap="sm" justify="center">{actions}</Cluster> : undefined}
    />
  );
}
