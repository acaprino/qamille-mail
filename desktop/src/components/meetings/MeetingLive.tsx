// The meeting being recorded: the time, the levels of the two sources, "Pausa"/"Riprendi" and
// "Termina". Nothing else. The time and the levels come from the capture the indicator already
// polls once a second (the shell hands it down as `live`); this component asks for nothing. The
// buttons answer with the new capture, which goes back on the bus so every reader hears it, and
// the meeting is read again (after "Termina" it is a job in progress). The buttons are not disabled
// while the answer is awaited (a disabled button drops the keyboard focus for good): a press during
// that time is ignored, and the panel says `aria-busy`. Drawn with Sigrid's parts only: the time is the screen's one
// large figure (Metric), each source a LevelMeter of its last readings, the state a dot in the spot colour (what is
// running now) beside its word.
import { useEffect, useRef, useState } from 'react';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { Cluster, Column, Dot, Text } from '../../ui/Layout';
import { LevelMeter, Metric } from '../../ui/Meter';
import Note from '../../ui/Note';
import { errorText } from '../../lib/api';
import { backendText, tr } from '../../lib/i18n';
import { meetingCall, publishCapture, stateLabel, type CaptureSnapshot, type MeetingDetail } from '../../lib/meetings';
import { keepFocusInDetail } from '../../lib/meetings-focus';
import { clockLabel } from '../../lib/meetings-view';

export type MeetingLiveProps = {
  detail: MeetingDetail;
  /** The capture the bus holds. It is another meeting's, or none, until the first poll. */
  live: CaptureSnapshot;
  notify: (message: string, error?: boolean) => void;
  onchange: (detail: MeetingDetail) => void;
};

/** How many readings each meter shows, oldest first. */
const READINGS = 7;
/** The level is a power: its root, so a quiet voice still shows. */
const loudness = (level: number) => Math.sqrt(Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0)));

export default function MeetingLive({ detail, live, notify, onchange }: MeetingLiveProps) {
  /** The bus when it is about this meeting; until then, what the meeting itself was read with. */
  const capture = live.meeting_id === detail.meeting.id ? live : detail.capture;
  const paused = capture.state === 'paused';
  const settled = capture.state === 'recording' || paused;
  const label = capture.state === 'recording' ? tr('In registrazione', 'Recording') : stateLabel(capture.state);
  const sources = [
    { name: tr('Microfono', 'Microphone'), level: paused ? 0 : capture.microphone_level },
    { name: tr('Audio del computer', 'Computer audio'), level: paused ? 0 : capture.system_level },
  ];

  // The last readings of each source, one more at each poll of the capture (about once a second).
  const [history, setHistory] = useState<number[][]>([[], []]);
  const levels = sources.map((source) => loudness(source.level));
  useEffect(() => {
    setHistory((before) => before.map((readings, index) => [...readings, levels[index] ?? 0].slice(-READINGS)));
  }, [capture.elapsed_ms, levels[0], levels[1]]);

  const [busy, setBusyState] = useState(false);
  const busyRef = useRef(false);
  const setBusy = (value: boolean) => {
    busyRef.current = value;
    setBusyState(value);
  };
  // Read after an await: the props as they are now.
  const latest = useRef({ detail, notify, onchange });
  latest.current = { detail, notify, onchange };

  async function control(command: 'meeting_pause' | 'meeting_resume' | 'meeting_stop') {
    if (busyRef.current) return;
    setBusy(true);
    try {
      publishCapture(await meetingCall<CaptureSnapshot>(command));
      latest.current.onchange(
        await meetingCall<MeetingDetail>('meeting_read', { id: latest.current.detail.meeting.id }),
      );
    } catch (error) {
      latest.current.notify(errorText(error), true);
    } finally {
      setBusy(false);
      void keepFocusInDetail();
    }
  }

  return (
    <Column
      as="section"
      aria-label={tr('Registrazione', 'Recording')}
      aria-busy={busy ? 'true' : undefined}
      align="center"
      gap="lg"
      pad="xl"
    >
      <Cluster gap="xs">
        <Dot tone={paused ? 'neutral' : 'spot'} />
        <Text variant="strong">{label}</Text>
      </Cluster>
      <Metric variant="plain" size="lg" label={tr('Tempo trascorso', 'Elapsed time')} value={clockLabel(capture.elapsed_ms)} />
      {capture.warnings?.map((warning) => <Note key={warning} tone="warning" title={backendText(warning)} />)}
      <Cluster gap="lg" justify="center">
        {sources.map((source, index) => (
          <Column key={source.name} align="center" gap="xs">
            <LevelMeter levels={history[index]?.length ? history[index] : [levels[index] ?? 0]} label={source.name} />
            <Text variant="note">{source.name}</Text>
          </Column>
        ))}
      </Cluster>
      <Cluster justify="center">
        <Button
          variant="secondary"
          disabled={!settled}
          onClick={() => void control(paused ? 'meeting_resume' : 'meeting_pause')}
        >
          <Icon name={paused ? 'play' : 'pause'} size={15} />
          {paused ? tr('Riprendi', 'Resume') : tr('Pausa', 'Pause')}
        </Button>
        <Button variant="primary" onClick={() => void control('meeting_stop')}>
          <Icon name="stop" size={15} />
          {tr('Termina', 'Stop')}
        </Button>
      </Cluster>
      <Text variant="note">
        {tr(
          'Dopo «Termina» la trascrizione e la sintesi partono da sole.',
          'After “Stop” the transcript and the summary start by themselves.',
        )}
      </Text>
    </Column>
  );
}
