// «Ascolta la registrazione» opens a scoped audio URL and shows it in Sigrid's AudioPlayer.
// The webview requests ranges as it plays or seeks. The player says where
// it is (`ontime`, which the transcript follows) and the page moves it (`player`, from a stamp of the transcript).
// A meeting whose audio stays because Settings keeps it offers «Elimina audio» here (`ondiscard`); one kept for a
// reason of its own (an empty transcript, a recording with gaps) has it in its note.
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { Cluster, Column } from '../../ui/Layout';
import Note from '../../ui/Note';
import { AudioPlayer, type AudioPlayerHandle } from '../../ui/Transcript';
import { errorText } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { KEPT_BY_CHOICE, meetingCall, type MeetingDetail } from '../../lib/meetings';

export type MeetingAudioProps = {
  detail: MeetingDetail;
  player: Ref<AudioPlayerHandle>;
  /** Where the recording is, in seconds; `null` once there is no player. */
  ontime: (seconds: number | null) => void;
  ondiscard: () => void;
};

/** The recording is there to be heard: saved, not deleted, made of the app's own chunks. */
export function hasRecording(detail: MeetingDetail): boolean {
  return !detail.audio_removed && detail.capture.state === 'saved' && detail.capture.chunks.length > 0;
}

function releaseAudio(uri: string) {
  void meetingCall('meeting_audio_release', { uri }).catch((error) => console.warn('Meeting audio release failed', error));
}

export default function MeetingAudio({ detail, player, ontime, ondiscard }: MeetingAudioProps) {
  const id = detail.meeting.id;
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timeChanged = useRef(ontime);
  timeChanged.current = ontime;
  const generation = useRef(0);
  const pending = useRef(false);
  const opened = useRef<string | null>(null);

  const available = hasRecording(detail);
  useLayoutEffect(() => {
    setSrc(null);
    setError(null);
    setLoading(false);
    timeChanged.current(null);
    return () => {
      generation.current++;
      pending.current = false;
      if (opened.current) releaseAudio(opened.current);
      opened.current = null;
    };
  }, [id, available]);

  async function load() {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setError(null);
    const request = ++generation.current;
    try {
      const uri = await meetingCall<string>('meeting_audio', { id });
      if (request !== generation.current) {
        releaseAudio(uri);
        return;
      }
      opened.current = uri;
      setSrc(uri);
      timeChanged.current(0);
    } catch (failed) {
      if (request === generation.current) setError(errorText(failed));
    } finally {
      if (request === generation.current) {
        pending.current = false;
        setLoading(false);
      }
    }
  }

  function playbackFailed() {
    if (!opened.current) return;
    releaseAudio(opened.current);
    opened.current = null;
    setSrc(null);
    timeChanged.current(null);
    setError(tr('Impossibile riprodurre la registrazione. Riprova.', 'Could not play the recording. Try again.'));
  }

  if (!available) return null;
  const seconds = detail.capture.chunks.reduce((end, chunk) => Math.max(end, chunk.end_ms), 0) / 1000;
  const discard = detail.audio_kept === KEPT_BY_CHOICE && (
    <Button variant="text" onClick={ondiscard}>
      <Icon name="trash" size={15} />
      {tr('Elimina audio', 'Delete audio')}
    </Button>
  );

  return (
    <Column gap="sm" onErrorCapture={(event) => {
      if (event.target instanceof HTMLAudioElement) playbackFailed();
    }}>
      {src ? (
        <AudioPlayer
          ref={player}
          plain
          src={src}
          label={tr(`Registrazione di «${detail.meeting.title}»`, `Recording of “${detail.meeting.title}”`)}
          duration={seconds}
          onTimeChange={(time) => ontime(time)}
        />
      ) : (
        <Cluster>
          <Button variant="secondary" loading={loading} onClick={() => void load()}>
            <Icon name="headphones" size={15} />
            {tr('Ascolta la registrazione', 'Listen to the recording')}
          </Button>
          {discard}
        </Cluster>
      )}
      {src && discard && <Cluster justify="end">{discard}</Cluster>}
      {error && <Note tone="error" title={error} />}
    </Column>
  );
}
