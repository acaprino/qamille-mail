// The Trascrizione tab: Sigrid's Transcript, one passage per segment with the moment it starts, read-only, and
// "Copia" (the text with the times). A meeting from before the versions has its plain text, with no times: it is one
// block of text. `highlight` is the segment a search result pointed at: it is the transcript's current passage (the
// selection's ground, `aria-current`), brought into view once when it appears; the Transcript does not move again
// while the reader is inside it, nor when the page re-reads the meeting. While the recording is listened to, the
// passage being heard is the current one, and a stamp sends the recording there.
import Icon from '../../ui/Icon';
import { Column, Text } from '../../ui/Layout';
import { Toolbar, ToolbarButton, ToolbarSpacer } from '../../ui/Toolbar';
import { Transcript } from '../../ui/Transcript';
import { tr } from '../../lib/i18n';
import type { MeetingDetail } from '../../lib/meetings';
import { transcriptRows } from '../../lib/meetings-view';

export type MeetingTranscriptProps = {
  detail: MeetingDetail;
  highlight?: string | null;
  /** Where the recording being listened to is, in seconds: its passage is the current one. `null`: none plays. */
  time?: number | null;
  /** A stamp was pressed: the recording goes there. Absent while nothing is listened to: the stamps are text. */
  onseek?: (seconds: number) => void;
  oncopy: () => void;
};

export default function MeetingTranscript({ detail, highlight = null, time = null, onseek, oncopy }: MeetingTranscriptProps) {
  const rows = transcriptRows(detail);
  const timed = rows.some((row) => row.time);
  const segments = rows.filter((row) => row.time).map((row) => ({ id: row.id, start: row.start, text: row.text }));
  const hit = segments.find((segment) => segment.id === highlight);

  return (
    // As tall as the tab's body: the transcript scrolls by itself, the tools stay above it.
    <Column fill gap="sm">
      <Toolbar aria-label={tr('Azioni sulla trascrizione', 'Transcript actions')}>
        {timed && <Text variant="note">{tr('Testo unico, con l’ora di ogni passaggio', 'One text, with the time of every passage')}</Text>}
        <ToolbarSpacer />
        <ToolbarButton label={tr('Copia', 'Copy')} icon={<Icon name="copy" size={16} />} onClick={oncopy}>
          {tr('Copia', 'Copy')}
        </ToolbarButton>
      </Toolbar>
      {timed ? (
        <Transcript
          label={tr('Trascrizione della riunione', 'Meeting transcript')}
          segments={segments}
          time={time ?? hit?.start}
          onSeek={onseek ? (seconds) => onseek(seconds) : undefined}
        />
      ) : (
        rows.map((row) => (
          // Content, not interface: selectable and copied as text (Sigrid's data-selectable).
          <Text key={row.id} as="p" pre data-selectable="">
            {row.text}
          </Text>
        ))
      )}
    </Column>
  );
}
