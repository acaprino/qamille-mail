import { useEffect, useRef } from 'react';
import { useMedia } from '../ui/AppShell';
import AttachmentViewer, { type ViewerPage } from '../ui/AttachmentViewer';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { Cluster, Column, Loading, Skeleton, Text, ToggleGroup, ToggleGroupItem } from '../ui/Layout';
import Note from '../ui/Note';
import { CommandError, call, errorText } from '../lib/api';
import { decodeSourceFrame } from '../lib/embedded-preview/source-frame';
import { EmbeddedPreviewSession } from '../lib/embedded-preview/session';
import { humanSize } from '../lib/file-size';
import { engineText, fixedBackendText, isItalian, tr } from '../lib/i18n';
import { savedFileActions, savedFileNotice } from '../lib/saved-file';
import { useReactive } from '../lib/store';
import type { NoticeAction } from '../ui/Toaster';
import type { Attachment } from '../lib/types';

/**
 * The preview of an attachment, inside the attachment panel, which shows its name and closes it. The pages are drawn
 * by Sigrid's AttachmentViewer, embedded in the panel: one under the other, each asked of the engine as it comes into
 * view, with the zoom and the rotation of the viewer.
 */
export type AttachmentPreviewProps = {
  emailId: number;
  attachment: Attachment;
  /** A document inside an attached message: attachment indexes from `attachment`. */
  path?: number[];
  notify: (message: string, error?: boolean, actions?: NoticeAction[]) => void;
  /**
   * The preview is the whole body of a panel: it has its own room at the edges, and the pages take the height the panel has
   * left. Absent (a tab, whose page scrolls), they stop at the height Sigrid gives a viewer inside a page.
   */
  fill?: boolean;
};

/** A4 upright: the place of a page until the first one drawn gives the real measures. */
const A4 = { width: 210, height: 297 };
/**
 * The dots per inch a page is drawn at for a zoom of the viewer (1 is the width of the column): sharp at that width,
 * sharper as the column widens, up to what the engine still draws quickly.
 */
export const dpiFor = (zoom: number) => Math.min(216, Math.round(120 * Math.max(1, zoom)));

/** The width and height of a PNG, from its header (IHDR: bytes 16 to 23, big-endian). */
export function pngSize(image: ArrayBuffer): { width: number; height: number } | null {
  if (image.byteLength < 24) return null;
  const view = new DataView(image);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}
const noPath: number[] = [];

function uniqueWarnings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}
const engineError = (error: unknown) =>
  engineText(error instanceof Error ? error.message : String(error), 'L’anteprima di questo documento non è riuscita: scaricalo per aprirlo.');

export default function AttachmentPreview({ emailId, attachment, path = noPath, notify, fill = false }: AttachmentPreviewProps) {
  // Everything here is read again after awaits: it lives in one always-current object.
  const s = useReactive(() => ({
    status: 'loading' as 'loading' | 'visual' | 'text' | 'empty' | 'error',
    session: null as EmbeddedPreviewSession | null,
    /** Every page of the document, in order: its measures, and its image once the engine has drawn it. */
    pages: [] as ViewerPage[],
    /** The viewer's zoom: 1 is the width of the column. */
    zoom: 1,
    /** Quarter turns clockwise, for a scan that came in sideways. */
    rotation: 0,
    pageError: '',
    text: '',
    textLoading: false,
    errorMessage: '',
    warnings: [] as string[],
    saving: false,
  }));
  const tokens = useRef({ open: 0, text: 0 });
  // The images drawn so far (their object URL and the resolution they were drawn at), the pages whose own measures
  // are known, and the pages waiting for the engine: it draws one at a time, the one asked last first.
  const drawn = useRef(new Map<number, { dpi: number; url: string }>());
  const measured = useRef(new Set<number>());
  const queue = useRef<number[]>([]);
  const drawing = useRef(false);
  const openingSession = useRef<EmbeddedPreviewSession | null>(null);
  // The latest props, for work that started before they changed.
  const props = useRef({ emailId, attachment, path, notify });
  props.current = { emailId, attachment, path, notify };
  const nested = () => (props.current.path.length ? { path: [...props.current.path] } : {});

  function releaseImages() {
    for (const image of drawn.current.values()) URL.revokeObjectURL(image.url);
    drawn.current.clear();
    measured.current.clear();
    queue.current = [];
    s.pages = [];
  }
  function releaseDocument() {
    const current = s.session;
    const opening = openingSession.current;
    openingSession.current = null;
    s.session = null;
    releaseImages();
    opening?.dispose();
    current?.dispose();
  }

  async function open() {
    const mine = ++tokens.current.open;
    tokens.current.text += 1;
    releaseDocument();
    s.text = '';
    s.textLoading = false;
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
      if (source.kind === 'image') {
        await showPicture(source.bytes, mine);
        return;
      }
      next = new EmbeddedPreviewSession();
      openingSession.current = next;
      await next.open(source.kind, source.bytes);
      if (mine !== tokens.current.open) return;
      openingSession.current = null;
      s.session = next;
      s.pages = Array.from({ length: next.pageCount }, () => ({ ...A4 }));
      s.warnings = uniqueWarnings(next.warnings);
      // The first page before the viewer appears: it gives the measures the others keep their place with.
      await drawPage(0, mine);
      if (mine !== tokens.current.open) return;
      s.status = 'visual';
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
      if (code === 'empty_file') {
        s.status = 'empty';
        return;
      }
      s.status = 'error';
      s.errorMessage = next ? engineError(error) : errorText(error);
    }
  }

  /** A picture is its own only page: the browser draws it, at any zoom. */
  async function showPicture(bytes: ArrayBuffer, expectedOpen: number) {
    const file = new Blob([bytes]);
    let picture: ImageBitmap;
    try {
      picture = await createImageBitmap(file);
    } catch {
      throw new Error(tr('Il file dell’immagine è danneggiato o non è leggibile.', 'The picture file is damaged or cannot be read.'));
    }
    const { width, height } = picture;
    picture.close();
    if (expectedOpen !== tokens.current.open) return;
    const url = URL.createObjectURL(file);
    drawn.current.set(0, { dpi: Infinity, url });
    s.pages = [{ width, height, src: url }];
    s.status = 'visual';
  }

  /**
   * Draws a page at the resolution of the zoom, unless it is already drawn that sharp. False when the engine failed
   * or the document is no longer the one on screen.
   */
  async function drawPage(index: number, expectedOpen = tokens.current.open): Promise<boolean> {
    const current = s.session;
    if (!current || index < 0 || index >= s.pages.length) return true;
    const dpi = dpiFor(s.zoom);
    if ((drawn.current.get(index)?.dpi ?? 0) >= dpi) return true;
    try {
      const image = await current.render(index + 1, dpi);
      if (expectedOpen !== tokens.current.open) return false;
      const before = drawn.current.get(index);
      if (before && before.dpi >= dpi) return true;
      const url = URL.createObjectURL(new Blob([image], { type: 'image/png' }));
      if (before) URL.revokeObjectURL(before.url);
      drawn.current.set(index, { dpi, url });
      const size = pngSize(image);
      // The first measures known are the best guess for the pages not drawn yet: most documents have one page size.
      const guess = size && measured.current.size === 0 ? size : null;
      if (size) measured.current.add(index);
      s.pages = s.pages.map((page, at) =>
        at === index ? { ...(size ?? page), src: url } : guess && !measured.current.has(at) ? { ...page, ...guess } : page,
      );
      s.pageError = '';
      return true;
    } catch (error) {
      if (expectedOpen !== tokens.current.open) return false;
      s.pageError = engineError(error);
      return false;
    }
  }

  /** A page has come near the view (or the zoom changed under it): it joins the pages to draw. */
  function needPage(index: number) {
    queue.current = queue.current.filter((waiting) => waiting !== index);
    queue.current.push(index);
    void drawQueued();
  }
  async function drawQueued() {
    if (drawing.current) return;
    drawing.current = true;
    try {
      while (queue.current.length) {
        const index = queue.current.pop()!;
        if (!(await drawPage(index))) {
          // The engine failed or the document changed: what was waiting is asked again when it is back in view.
          queue.current = [];
          break;
        }
      }
    } finally {
      drawing.current = false;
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
  }

  const { status, session, pages, zoom, rotation, pageError, text, textLoading } = s;
  // As they are read: in Italian the notes without a translation are one sentence.
  const notes = uniqueWarnings(
    s.warnings.map((note) => engineText(note, 'Alcune parti del documento non si vedono nell’anteprima: ci sono nel file scaricato.')),
  );
  // Text, a wait and an error scroll with the panel. So does a document with many notes over it, or with any in a window
  // shorter than 620 px, as the app's zoom can make it (at 100 % the smallest has 630): they do not shrink, and could
  // leave its pages no height.
  const tall = useMedia('(height >= 620px)');
  const noteCount = notes.length + (s.errorMessage ? 1 : 0) + (pageError ? 1 : 0);
  const filled = fill && status === 'visual' && noteCount <= (tall ? 4 : 0);
  const shown =
    status === 'text'
      ? tr('Testo estratto', 'Extracted text')
      : status === 'visual'
        ? session ? tr('Anteprima documento', 'Document preview') : tr('Immagine', 'Picture')
        : tr('Anteprima', 'Preview');

  return (
    <Column as="section" gap="md" pad={fill ? 'lg' : undefined} fill={filled} aria-label={tr('Anteprima dell’allegato', 'Attachment preview')}>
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
              <Button variant="secondary" disabled={status === 'loading'} onClick={() => void open()}>
                {tr('Riprova l’anteprima', 'Retry preview')}
              </Button>
              <Button variant="text" disabled={textLoading} onClick={() => void loadText()}>
                {tr('Mostra il testo estratto', 'Show extracted text')}
              </Button>
            </Cluster>
          )}
        />
      )}
      {!!notes.length && <Note title={tr('Note sull’anteprima', 'Preview notes')} items={notes} />}

      {status === 'loading' ? (
        <Loading label={textLoading ? tr('Estrazione del testo…', 'Extracting text…') : tr('Preparazione dell’anteprima…', 'Preparing preview…')}>
          <Column gap="md" pad="sm"><Skeleton width="84%" line /><Skeleton width="62%" line /></Column>
        </Loading>
      ) : status === 'visual' ? (
        <>
          {pageError && (
            <Note
              tone="error"
              title={pageError}
              actions={
                <Button variant="secondary" onClick={() => void open()}>
                  {tr('Riprova l’anteprima', 'Retry preview')}
                </Button>
              }
            />
          )}
          {/* The panel names the file: the viewer's own head says what it shows and the page one is at. */}
          <AttachmentViewer
            presentation="inline"
            bounded={!filled}
            title={shown}
            status={{ kind: 'ready' }}
            pages={pages}
            zoom={zoom}
            onZoomChange={(next) => (s.zoom = next)}
            rotation={rotation}
            onRotationChange={(next) => (s.rotation = next)}
            onNeedPage={needPage}
          />
        </>
      ) : status === 'text' ? (
        // The text as it came out of the file, selectable to copy (Sigrid's `mono` text is).
        <Text as="div" pre mono>
          {fixedBackendText(text)}
        </Text>
      ) : status === 'empty' ? (
        <Note title={tr('Il file è vuoto.', 'The file is empty.')} />
      ) : null}
    </Column>
  );
}
