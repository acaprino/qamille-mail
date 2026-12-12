import { useEffect, useRef } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { Cluster, Column, Loading, Skeleton, Text, ToggleGroup, ToggleGroupItem } from '../ui/Layout';
import Note from '../ui/Note';
import Select from '../ui/Select';
import { Toolbar, ToolbarButton, ToolbarPager } from '../ui/Toolbar';
import { CommandError, call, errorText } from '../lib/api';
import { decodeSourceFrame } from '../lib/embedded-preview/source-frame';
import { EmbeddedPreviewSession } from '../lib/embedded-preview/session';
import { humanSize } from '../lib/file-size';
import { fixedBackendText, isItalian, tr } from '../lib/i18n';
import { savedFileActions, savedFileNotice } from '../lib/saved-file';
import { useReactive } from '../lib/store';
import type { NoticeAction } from '../ui/Toaster';
import type { Attachment } from '../lib/types';
import './AttachmentPreview.css';

/** The preview of an attachment, inside the attachment panel, which shows its name and closes it. */
export type AttachmentPreviewProps = {
  emailId: number;
  attachment: Attachment;
  /** A document inside an attached message: attachment indexes from `attachment`. */
  path?: number[];
  notify: (message: string, error?: boolean, actions?: NoticeAction[]) => void;
};

const zooms = [
  { label: '75%', dpi: 72 },
  { label: '100%', dpi: 96 },
  { label: '150%', dpi: 144 },
  { label: '200%', dpi: 192 },
];
const noPath: number[] = [];

function uniqueWarnings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export default function AttachmentPreview({ emailId, attachment, path = noPath, notify }: AttachmentPreviewProps) {
  // Everything here is read again after awaits: it lives in one always-current object.
  const s = useReactive(() => ({
    status: 'loading' as 'loading' | 'visual' | 'text' | 'error',
    session: null as EmbeddedPreviewSession | null,
    page: 1,
    pageCount: 0,
    zoomIndex: 1,
    image: null as { url: string; page: number; zoomIndex: number } | null,
    pageLoading: false,
    pageError: '',
    text: '',
    textLoading: false,
    errorMessage: '',
    warnings: [] as string[],
    saving: false,
  }));
  const tokens = useRef({ open: 0, page: 0, text: 0 });
  const openingSession = useRef<EmbeddedPreviewSession | null>(null);
  // The latest props, for work that started before they changed.
  const props = useRef({ emailId, attachment, path, notify });
  props.current = { emailId, attachment, path, notify };
  const nested = () => (props.current.path.length ? { path: [...props.current.path] } : {});

  function releaseImage() {
    if (s.image) URL.revokeObjectURL(s.image.url);
    s.image = null;
  }
  function releaseDocument() {
    const current = s.session;
    const opening = openingSession.current;
    openingSession.current = null;
    s.session = null;
    releaseImage();
    opening?.dispose();
    current?.dispose();
  }

  async function open(requestedPage = 1) {
    const mine = ++tokens.current.open;
    tokens.current.page += 1;
    tokens.current.text += 1;
    releaseDocument();
    s.page = requestedPage;
    s.pageCount = 0;
    s.text = '';
    s.textLoading = false;
    s.pageLoading = false;
    s.pageError = '';
    s.errorMessage = '';
    s.warnings = [];
    s.status = 'loading';
    let next: EmbeddedPreviewSession | null = null;
    try {
      const source = decodeSourceFrame(
        await call<ArrayBuffer>('attachment_preview_source', {
          emailId: props.current.emailId,
          attachmentId: props.current.attachment.id,
          ...nested(),
        }),
      );
      if (mine !== tokens.current.open) return;
      next = new EmbeddedPreviewSession();
      openingSession.current = next;
      await next.open(source.kind, source.bytes);
      if (mine !== tokens.current.open) return;
      openingSession.current = null;
      s.session = next;
      s.pageCount = next.pageCount;
      s.page = Math.max(1, Math.min(requestedPage, s.pageCount));
      s.warnings = uniqueWarnings(next.warnings);
      s.status = 'visual';
      await loadPage(mine);
    } catch (error) {
      if (next && openingSession.current === next) {
        openingSession.current = null;
        next.dispose();
      }
      if (mine !== tokens.current.open) return;
      const code = error instanceof CommandError ? error.code : undefined;
      if (code === 'preview_unsupported') {
        await loadText(mine);
        return;
      }
      s.status = 'error';
      s.errorMessage = errorText(error);
    }
  }

  async function loadPage(expectedOpen = tokens.current.open) {
    const current = s.session;
    if (!current) return;
    if (!current.isOpen) return open(s.page);
    const mine = ++tokens.current.page;
    const { page, zoomIndex } = s;
    s.pageLoading = true;
    s.pageError = '';
    try {
      const image = await current.render(page, zooms[zoomIndex].dpi);
      if (mine !== tokens.current.page || expectedOpen !== tokens.current.open) return;
      releaseImage();
      s.image = { url: URL.createObjectURL(new Blob([image], { type: 'image/png' })), page, zoomIndex };
    } catch (error) {
      if (mine !== tokens.current.page || expectedOpen !== tokens.current.open) return;
      s.pageError = errorText(error);
    } finally {
      if (mine === tokens.current.page && expectedOpen === tokens.current.open) s.pageLoading = false;
    }
  }

  async function loadText(expectedOpen = tokens.current.open) {
    const mine = ++tokens.current.text;
    s.textLoading = true;
    s.status = 'loading';
    try {
      const result = await call<string>('read_attachment', {
        emailId: props.current.emailId,
        attachmentId: props.current.attachment.id,
        ...nested(),
      });
      if (mine !== tokens.current.text || expectedOpen !== tokens.current.open) return;
      s.text = result;
      s.errorMessage = '';
      s.status = 'text';
    } catch (error) {
      if (mine !== tokens.current.text || expectedOpen !== tokens.current.open) return;
      const message = errorText(error);
      if (s.session) {
        s.status = 'visual';
        s.errorMessage = message;
        props.current.notify(message, true);
      } else {
        s.status = 'error';
        s.errorMessage = message;
      }
    } finally {
      if (mine === tokens.current.text && expectedOpen === tokens.current.open) s.textLoading = false;
    }
  }

  const pathKey = path.join('/');
  useEffect(() => {
    void open();
    // open reads the current props itself.
  }, [emailId, attachment.id, pathKey]);
  useEffect(
    () => () => {
      tokens.current.open += 1;
      tokens.current.page += 1;
      tokens.current.text += 1;
      releaseDocument();
    },
    [],
  );

  async function saveAttachment() {
    if (s.saving) return;
    s.saving = true;
    try {
      const saved = await call<{ path: string; token: number; can_open?: boolean } | null>('attachment_save', {
        emailId: props.current.emailId,
        attachmentId: props.current.attachment.id,
        italian: isItalian(),
        ...nested(),
      });
      if (saved) {
        const { notify } = props.current;
        notify(
          savedFileNotice(tr(`Allegato salvato: ${saved.path}`, `Attachment saved: ${saved.path}`), saved.can_open),
          false,
          savedFileActions(saved.token, notify, saved.can_open),
        );
      }
    } catch (error) {
      props.current.notify(errorText(error), true);
    } finally {
      s.saving = false;
    }
  }
  function showVisual() {
    if (!s.session) return;
    s.status = 'visual';
    s.errorMessage = '';
    if (!s.image || s.image.page !== s.page || s.image.zoomIndex !== s.zoomIndex) void loadPage();
  }
  function changePage(delta: number) {
    const next = s.page + delta;
    if (next < 1 || next > s.pageCount || s.pageLoading) return;
    s.page = next;
    void loadPage();
  }
  function changeZoom() {
    if (!s.session) return;
    void loadPage();
  }

  const { status, session, page, pageCount, zoomIndex, image, pageLoading, pageError, text, textLoading } = s;
  const shown =
    status === 'text'
      ? tr('Testo estratto', 'Extracted text')
      : status === 'visual'
        ? tr('Anteprima documento', 'Document preview')
        : tr('Anteprima', 'Preview');

  return (
    <Column as="section" gap="md" aria-label={tr('Anteprima dell’allegato', 'Attachment preview')}>
      {/* The panel shows the name: a screen reader also hears the size and what is shown. */}
      <Text srOnly>{`${attachment.name}, ${humanSize(attachment.size)} · ${shown}`}</Text>
      <Cluster>
        <Button
          variant="icon"
          tip={tr('Scarica l’allegato', 'Download attachment')}
          aria-label={tr('Scarica l’allegato', 'Download attachment')}
          disabled={s.saving}
          onClick={() => void saveAttachment()}
        >
          <Icon name="download" size={16} />
        </Button>
        {session && (
          <ToggleGroup
            aria-label={tr('Contenuto dell’anteprima', 'Preview content')}
            value={status === 'text' ? 'text' : 'visual'}
            onValueChange={(value) => value === 'text' ? void loadText() : showVisual()}
          >
            <ToggleGroupItem value="visual" disabled={status === 'loading'}>
              {tr('Pagine', 'Pages')}
            </ToggleGroupItem>
            <ToggleGroupItem value="text" disabled={textLoading || status === 'loading'}>
              {tr('Testo', 'Text')}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </Cluster>

      {s.errorMessage && (
        <Note
          tone="error"
          title={s.errorMessage}
          actions={!session && (
            <Cluster>
              <Button variant="secondary" disabled={status === 'loading'} onClick={() => void open(page)}>
                {tr('Riprova l’anteprima', 'Retry preview')}
              </Button>
              <Button variant="text" disabled={textLoading} onClick={() => void loadText()}>
                {tr('Mostra il testo estratto', 'Show extracted text')}
              </Button>
            </Cluster>
          )}
        />
      )}
      {!!s.warnings.length && (
        <Note title={tr('Note sull’anteprima', 'Preview notes')} items={s.warnings.map(fixedBackendText)} />
      )}

      {status === 'loading' ? (
        <Loading label={textLoading ? tr('Estrazione del testo…', 'Extracting text…') : tr('Preparazione dell’anteprima…', 'Preparing preview…')}>
          <Column gap="md" pad="sm"><Skeleton width="84%" line /><Skeleton width="62%" line /></Column>
        </Loading>
      ) : status === 'visual' ? (
        <>
          <Toolbar aria-label={tr('Azioni sulla pagina', 'Page actions')} wrap>
            <ToolbarPager
              direction="horizontal"
              position={page}
              total={pageCount}
              previousLabel={tr('Pagina precedente', 'Previous page')}
              nextLabel={tr('Pagina successiva', 'Next page')}
              onPrevious={() => changePage(-1)}
              onNext={() => changePage(1)}
            />
            <Select
              aria-label={tr('Zoom', 'Zoom')}
              value={String(zoomIndex)}
              items={zooms.map((zoom, index) => ({ value: String(index), label: zoom.label }))}
              disabled={pageLoading}
              onChange={(next) => {
                s.zoomIndex = Number(next);
                changeZoom();
              }}
            />
            <ToolbarButton
              label={tr('Ricarica la pagina', 'Reload page')}
              icon={<Icon name="refresh" size={16} />}
              disabled={pageLoading}
              onClick={() => void loadPage()}
            />
            {/* In the row of the tools, so the page under it does not move while it is said. */}
            <Text variant="note" role="status">
              {pageLoading ? tr('Caricamento della pagina…', 'Loading page…') : ''}
            </Text>
          </Toolbar>
          {pageError && <Note tone="error" title={pageError} />}
          <div className="preview-canvas" aria-busy={pageLoading}>
            {image && image.page === page && image.zoomIndex === zoomIndex && (
              <img
                src={image.url}
                alt={tr(
                  `Pagina ${page} dell’allegato ${attachment.name}`,
                  `Page ${page} of attachment ${attachment.name}`,
                )}
              />
            )}
          </div>
        </>
      ) : status === 'text' ? (
        // The text as it came out of the file, selectable to copy (Sigrid's `mono` text is).
        <Text as="div" pre mono>
          {fixedBackendText(text)}
        </Text>
      ) : null}
    </Column>
  );
}
