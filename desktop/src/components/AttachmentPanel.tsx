import { useRef, useState } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { Column, Text } from '../ui/Layout';
import Panel from '../ui/Panel';
import SidePanel from '../ui/SidePanel';
import AttachedMessageView from './AttachedMessageView';
import AttachmentPreview from './AttachmentPreview';
import { isMessageAttachment } from '../lib/attached-message';
import { tr } from '../lib/i18n';
import { tick } from '../lib/tick';
import type { AttachedMessage, AttachedPart, Attachment } from '../lib/types';

export type AttachmentPanelProps = {
  emailId: number;
  attachment: Attachment;
  notify: (message: string, error?: boolean) => void;
  dark: boolean;
  close: () => void;
  presentation?: 'panel' | 'tab';
};

/** One opened level: the attachment itself (`path` empty) or a part inside it. */
interface Level {
  name: string;
  size: number;
  mime: string;
  path: number[];
  message: boolean;
  /** Where the reader was when a deeper level opened, restored on the way back (in a tab, which scrolls the page). */
  scrollTop: number;
}

const levelKey = (level: Level) => level.path.join('/');

export default function AttachmentPanel({ emailId, attachment, notify, dark, close, presentation = 'panel' }: AttachmentPanelProps) {
  // The parent re-creates the panel for every top-level attachment (key).
  const [levels, setLevels] = useState<Level[]>(() => [
    {
      name: attachment.name,
      size: attachment.size,
      mime: attachment.mime,
      path: [],
      message: isMessageAttachment(attachment.name, attachment.mime),
      scrollTop: 0,
    },
  ]);
  const current = levels[levels.length - 1];
  const parent = levels.length > 1 ? levels[levels.length - 2] : null;
  const panel = useRef<HTMLDivElement>(null);
  // In a tab the page around the panel scrolls; in the side panel each level is a new panel, which starts at the top.
  const scrollArea = () => panel.current?.closest<HTMLElement>('[role=tabpanel]');

  // Parsed messages by level, so going back does not read and parse the file again.
  const messages = useRef(new Map<string, AttachedMessage>());

  // The content swap removes the button that had focus: keep focus in the
  // panel, or the app's single-key shortcuts would act on the mail behind it.
  async function settle(scrollTop: number) {
    await tick();
    panel.current?.focus({ preventScroll: true });
    const area = scrollArea();
    if (!area) return;
    area.scrollTop = scrollTop;
    requestAnimationFrame(() => {
      if (area.isConnected) area.scrollTop = scrollTop;
    });
  }
  async function openPart(part: AttachedPart) {
    const here = { ...current, scrollTop: scrollArea()?.scrollTop ?? 0 };
    setLevels([
      ...levels.slice(0, -1),
      here,
      {
        name: part.name,
        size: part.size,
        mime: part.mime,
        path: [...current.path, part.index],
        message: part.message,
        scrollTop: 0,
      },
    ]);
    await settle(0);
  }
  async function back() {
    if (levels.length < 2) return;
    const next = levels.slice(0, -1);
    setLevels(next);
    await settle(next[next.length - 1].scrollTop);
  }
  async function showAsFile() {
    setLevels([...levels.slice(0, -1), { ...current, message: false }]);
    await settle(0);
  }

  const content = current.message ? (
    <AttachedMessageView
      key={levelKey(current)}
      emailId={emailId}
      attachmentId={attachment.id}
      path={current.path}
      notify={notify}
      dark={dark}
      cached={messages.current.get(levelKey(current)) ?? null}
      loaded={(message) => messages.current.set(levelKey(current), message)}
      openPart={(part) => void openPart(part)}
      showAsFile={() => void showAsFile()}
    />
  ) : (
    <AttachmentPreview
      key={levelKey(current)}
      emailId={emailId}
      attachment={{ ...attachment, name: current.name, size: current.size, mime: current.mime }}
      path={current.path}
      notify={notify}
      fill={presentation !== 'tab'}
    />
  );
  // The way back names where it leads: the level the shown one was opened from. An attached message is often named
  // by its subject: the name is cut where the row ends, its whole kept as the hint.
  const backTo = parent && (
    <Button variant="text" inline aria-label={tr(`Torna a ${parent.name}`, `Back to ${parent.name}`)} onClick={() => void back()}>
      <Icon name="back" size={16} />
      <Text truncate>{parent.name}</Text>
    </Button>
  );
  if (presentation === 'tab') {
    return (
      <div ref={panel} tabIndex={-1}>
        {backTo && (
          <Column gap="sm" align="start">
            {backTo}
          </Column>
        )}
        {content}
      </div>
    );
  }
  return (
    <SidePanel aria-label={current.name} ref={panel} onOpen={() => panel.current?.focus()} onClose={close} onScrim={close}>
      <Panel
        key={`${levelKey(current)}:${current.message}`}
        title={current.name}
        actions={
          <Button
            variant="icon"
            aria-label={tr('Chiudi l’allegato', 'Close attachment')}
            tip={tr('Chiudi l’allegato', 'Close attachment')}
            onClick={close}
          >
            <Icon name="close" size={16} />
          </Button>
        }
        tools={backTo}
      >
        {/* A preview has its own room at the edges: the height of the panel reaches only the part right inside it. */}
        {current.message ? <Column pad="lg">{content}</Column> : content}
      </Panel>
    </SidePanel>
  );
}
