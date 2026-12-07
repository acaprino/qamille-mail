import { useEffect, useState } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { DescriptionList } from '../ui/ItemList';
import { Column, Heading, Loading, Skeleton } from '../ui/Layout';
import Note from '../ui/Note';
import { call, errorText, fullDate } from '../lib/api';
import { tr } from '../lib/i18n';
import type { Attachment, Email } from '../lib/types';
import AttachmentPanel from './AttachmentPanel';
import { MessageAttachments, MessageBody } from './MessageContent';

/** A result opened in a tab of its own: a message or one of its attachments. */
export type AssistantResultTab = { id: string; title: string; icon: 'mail' | 'attach' } & (
  | { kind: 'mail'; emailId: number }
  | { kind: 'attachment'; emailId: number; attachmentId: number }
);

type MessageLoad =
  | { status: 'loading' }
  | { status: 'ready'; email: Email }
  | { status: 'error'; message: string };

export default function AssistantResult({ tab, dark, notify, openMail, openAttachment, close }: {
  tab: AssistantResultTab;
  dark: boolean;
  notify: (message: string, error?: boolean) => void;
  openMail: (email: Email) => void;
  openAttachment: (emailId: number, file: Attachment) => void;
  close: () => void;
}) {
  const [load, setLoad] = useState<MessageLoad>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { emailId } = tab;
  useEffect(() => {
    let active = true;
    // Reading a source leaves the main inbox selection and unread flags alone.
    void call<Email>('read_mail', { id: emailId }).then(
      (email) => { if (active) setLoad({ status: 'ready', email }); },
      (error: unknown) => { if (active) setLoad({ status: 'error', message: errorText(error) }); },
    );
    return () => { active = false; };
  }, [emailId, attempt]);

  if (load.status === 'loading') {
    return (
      <Column pad="md">
        <Loading label={tr('Apertura del risultato…', 'Opening result…')}>
          <Skeleton width="72%" line />
          <Skeleton width="48%" line />
        </Loading>
      </Column>
    );
  }
  if (load.status === 'error') {
    return (
      <Column pad="md">
        <Note tone="error" title={load.message} actions={
          <Button variant="text" onClick={() => {
            setLoad({ status: 'loading' });
            setAttempt((previous) => previous + 1);
          }}>
            {tr('Riprova', 'Try again')}
          </Button>
        } />
      </Column>
    );
  }

  const { email } = load;
  if (tab.kind === 'attachment') {
    const file = email.attachments.find((attachment) => attachment.id === tab.attachmentId);
    return (
      <Column gap="md" pad="md">
        <Heading level={2}>{file?.name ?? tab.title}</Heading>
        <Column align="start">
          <Button variant="text" onClick={() => openMail(email)}>
            <Icon name="mail" size={16} />
            {tr('Email di origine', 'Source email')}
          </Button>
        </Column>
        {file ? (
          <AttachmentPanel attachment={file} emailId={email.id} dark={dark} notify={notify} close={close} presentation="tab" />
        ) : (
          <Note tone="error" title={tr('L’allegato non è più disponibile', 'This attachment is no longer available')} />
        )}
      </Column>
    );
  }

  return (
    <Column gap="md" pad="md">
      <Heading level={2}>{email.subject || tr('(Senza oggetto)', '(No subject)')}</Heading>
      <DescriptionList items={[
        { name: tr('Da', 'From'), value: email.from_name ? `${email.from_name} <${email.from_addr}>` : email.from_addr },
        email.to.length > 0 && { name: tr('A', 'To'), value: email.to.join(', ') },
        email.cc.length > 0 && { name: 'Cc', value: email.cc.join(', ') },
        { name: tr('Data', 'Date'), value: fullDate(email.date, email.date_missing) },
      ]} />
      <MessageBody email={email} dark={dark} notify={notify} />
      <MessageAttachments files={email.attachments} onOpen={(file) => openAttachment(email.id, file)} />
    </Column>
  );
}
