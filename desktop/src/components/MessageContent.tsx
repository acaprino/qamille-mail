import type { MouseEvent } from 'react';
import Icon from '../ui/Icon';
import { ItemGroup, ItemList, ItemRow } from '../ui/ItemList';
import { isMessageAttachment } from '../lib/attached-message';
import { humanSize } from '../lib/file-size';
import { tr } from '../lib/i18n';
import type { Attachment, Email } from '../lib/types';
import MessageHtml from './MessageHtml';

export function MessageBody({ email, dark, notify }: {
  email: Pick<Email, 'id' | 'account_id' | 'body' | 'body_html'>;
  dark: boolean;
  notify: (message: string, error?: boolean) => void;
}) {
  const text = (
    <article className="message-body selectable">{email.body}</article>
  );
  return email.body_html ? (
    <MessageHtml key={`${email.account_id}:${email.id}`} html={email.body_html} text={text} source={{ emailId: email.id }} notify={notify} dark={dark} />
  ) : text;
}

export function MessageAttachments({ files, currentId, onOpen }: {
  files: Attachment[];
  currentId?: number;
  onOpen: (file: Attachment, event: MouseEvent) => void;
}) {
  if (!files.length) return null;
  const title = tr('Allegati', 'Attachments');
  return (
    <ItemGroup level={3} flush title={title} count={files.length}>
      <ItemList flush aria-label={title}>
        {files.map((file) => {
          const message = isMessageAttachment(file.name, file.mime);
          return (
            <ItemRow
              key={file.id}
              title={file.name}
              leading={<Icon name={message ? 'mail' : 'clip'} size={16} />}
              description={message ? tr('Apri messaggio', 'Open message') : tr('Anteprima', 'Preview')}
              meta={humanSize(file.size)}
              current={currentId === file.id}
              onClick={(event) => onOpen(file, event)}
            />
          );
        })}
      </ItemList>
    </ItemGroup>
  );
}
