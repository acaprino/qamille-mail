// The Trascrizione tab: one line per segment, the time (`mm:ss`, `hh:mm:ss` past the hour) and the
// text, read-only, and "Copia" (the text with the times). A meeting from before the versions has
// its plain text, with no times. `highlight` is the segment a search result pointed at: it is
// marked and scrolled into view once, when it appears, and not again when the page re-reads the
// meeting (the reader may have scrolled away). Both top-level elements carry `meeting-transcript`,
// the class its rules are scoped under.
import { useEffect, useRef } from 'react';
import Icon from '../../ui/Icon';
import { Text } from '../../ui/Layout';
import { Toolbar, ToolbarButton, ToolbarSpacer } from '../../ui/Toolbar';
import { tr } from '../../lib/i18n';
import type { MeetingDetail } from '../../lib/meetings';
import { transcriptRows } from '../../lib/meetings-view';
import { tick } from '../../lib/tick';
import './MeetingTranscript.css';

export type MeetingTranscriptProps = {
  detail: MeetingDetail;
  highlight?: string | null;
  oncopy: () => void;
};

export default function MeetingTranscript({ detail, highlight = null, oncopy }: MeetingTranscriptProps) {
  const rows = transcriptRows(detail);
  const timed = rows.some((row) => row.time);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = highlight;
    if (!id) return;
    void tick().then(() => {
      const line = [...(list.current?.querySelectorAll<HTMLElement>('[data-segment-id]') ?? [])].find(
        (node) => node.dataset.segmentId === id,
      );
      line?.scrollIntoView({ block: 'center' });
    });
  }, [highlight]);

  return (
    <>
      <Toolbar aria-label={tr('Azioni sulla trascrizione', 'Transcript actions')}>
        {timed && <Text variant="note">{tr('Testo unico, con l’ora di ogni passaggio', 'One text, with the time of every passage')}</Text>}
        <ToolbarSpacer />
        <ToolbarButton label={tr('Copia', 'Copy')} icon={<Icon name="copy" size={16} />} onClick={oncopy}>
          {tr('Copia', 'Copy')}
        </ToolbarButton>
      </Toolbar>
      <div className="lines selectable meeting-transcript" ref={list}>
        {rows.map((row) => (
          <div
            key={row.id}
            className={['seg', !row.time && 'plain', row.id === highlight && 'hit'].filter(Boolean).join(' ')}
            data-segment-id={row.id}
            aria-current={row.id === highlight ? 'true' : undefined}
          >
            {row.time && <time>{row.time}</time>}
            <Text pre>{row.text}</Text>
          </div>
        ))}
      </div>
    </>
  );
}
