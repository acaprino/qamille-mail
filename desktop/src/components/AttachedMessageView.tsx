import { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { DescriptionList, ItemGroup, ItemList, ItemRow } from '../ui/ItemList';
import { Column, Heading, Loading, Skeleton, Text } from '../ui/Layout';
import Note from '../ui/Note';
import MessageHtml from './MessageHtml';
import { call, errorText, fullDate } from '../lib/api';
import { humanSize } from '../lib/file-size';
import { fixedBackendText, tr } from '../lib/i18n';
import type { AttachedMessage, AttachedPart } from '../lib/types';

export type AttachedMessageViewProps = {
  emailId: number;
  attachmentId: number;
  path: number[];
  notify: (message: string, error?: boolean) => void;
  dark: boolean;
  /** Already parsed by an earlier visit to this level. */
  cached?: AttachedMessage | null;
  loaded: (message: AttachedMessage) => void;
  openPart: (part: AttachedPart) => void;
  /** Shows the same attachment as a document or text instead. */
  showAsFile: () => void;
};

export default function AttachedMessageView({
  emailId,
  attachmentId,
  path,
  notify,
  dark,
  cached = null,
  loaded,
  openPart,
  showAsFile,
}: AttachedMessageViewProps) {
  // The panel re-creates this view for every level (key).
  const [message, setMessage] = useState<AttachedMessage | null>(cached);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(!cached);
  const shown = useRef(message);
  shown.current = message;
  const request = useRef(0);
  // A reply arriving after the panel moved on belongs to no level.
  useEffect(
    () => () => {
      request.current += 1;
    },
    [],
  );

  // The latest props, for a load that starts from an effect or a retry.
  const args = useRef({ emailId, attachmentId, path, loaded });
  args.current = { emailId, attachmentId, path, loaded };
  async function load() {
    const mine = ++request.current;
    const { emailId, attachmentId, path } = args.current;
    setLoading(true);
    setErrorMessage('');
    setMessage(null);
    shown.current = null;
    try {
      const result = await call<AttachedMessage>('read_attached_message', {
        emailId,
        attachmentId,
        ...(path.length ? { path: [...path] } : {}),
      });
      if (mine !== request.current) return;
      setMessage(result);
      args.current.loaded(result);
    } catch (error) {
      if (mine !== request.current) return;
      setErrorMessage(errorText(error));
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }

  const pathKey = path.join('/');
  useEffect(() => {
    if (!shown.current) void load();
    // load reads the current props itself.
  }, [emailId, attachmentId, pathKey]);

  const text = message && (
    <article className="message-body">{message.body}</article>
  );
  return (
    // Content, not interface: selectable and copied as text (Sigrid's data-selectable).
    <Column gap="md" aria-busy={loading} data-selectable="">
      {loading ? (
        <Loading label={tr('Apertura del messaggio allegato…', 'Opening the attached message…')}>
          <Column gap="md"><Skeleton width="84%" line /><Skeleton width="62%" line /></Column>
        </Loading>
      ) : errorMessage ? (
        <Note
          tone="error"
          title={fixedBackendText(errorMessage)}
          actions={<>
            <Button variant="text" onClick={() => void load()}>
              {tr('Riprova', 'Try again')}
            </Button>
            <Button variant="text" onClick={showAsFile}>
              {tr('Apri come file', 'Open as a file')}
            </Button>
          </>}
        />
      ) : message ? (
        <>
          <Heading level={2}>{message.subject}</Heading>
          {/* Who sent it, to whom and when: Sigrid's names beside their values. */}
          <DescriptionList
            aria-label={tr('Intestazione', 'Header')}
            items={[
              {
                name: tr('Da', 'From'),
                value: (
                  <>
                    <Text variant="strong">{message.from_name || message.from_addr || tr('Mittente sconosciuto', 'Unknown sender')}</Text>
                    {message.from_addr && message.from_addr !== message.from_name && <Text variant="muted"> &lt;{message.from_addr}&gt;</Text>}
                  </>
                ),
              },
              !!message.to.length && { name: tr('A', 'To'), value: message.to.join(', ') },
              !!message.cc.length && { name: 'Cc', value: message.cc.join(', ') },
              { name: tr('Data', 'Date'), value: <time>{fullDate(message.date ?? 0, message.date == null)}</time> },
            ]}
          />
          {message.body_html ? (
            <MessageHtml key={`${emailId}:${attachmentId}:${pathKey}`} html={message.body_html} text={text} source={{ emailId, attachmentId, path }} notify={notify} dark={dark} />
          ) : text}
          {!!message.attachments.length && (
            <ItemGroup title={tr('Allegati', 'Attachments')} count={message.attachments.length}>
              <ItemList aria-label={tr('Allegati', 'Attachments')}>
                {message.attachments.map((part) => (
                  <ItemRow
                    key={part.index}
                    title={part.name}
                    leading={<Icon name={part.message ? 'mail' : 'clip'} size={16} />}
                    description={part.message ? tr('Apri messaggio', 'Open message') : tr('Anteprima', 'Preview')}
                    meta={humanSize(part.size)}
                    onClick={() => openPart(part)}
                  />
                ))}
              </ItemList>
            </ItemGroup>
          )}
        </>
      ) : null}
    </Column>
  );
}
