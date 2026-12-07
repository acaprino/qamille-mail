// The recording of a meeting, to listen to beside its transcript: «Ascolta la registrazione» asks the backend for the
// whole audio (`meeting_audio`, one WAV sent as bytes) and then shows Sigrid's AudioPlayer, without a surface of its
// own on the detail. Nothing is read until it is asked for: an hour of audio is about 115 MB. The player says where
// it is (`ontime`, which the transcript follows) and the page moves it (`player`, from a stamp of the transcript).
// A meeting whose audio stays because Settings keeps it offers «Elimina audio» here (`ondiscard`); one kept for a
// reason of its own (an empty transcript, a recording with gaps) has it in its note.
import { useEffect, useRef, useState, type Ref } from 'react';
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

export default function MeetingAudio({ detail, player, ontime, ondiscard }: MeetingAudioProps) {
  const id = detail.meeting.id;
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ id, ontime });
  latest.current = { id, ontime };

  // Another meeting, or its audio gone: the player and its address go too.
  const available = hasRecording(detail);
  useEffect(() => {
    if (!src) return;
    return () => {
      URL.revokeObjectURL(src);
    };
  }, [src]);
  useEffect(() => {
    setSrc(null);
    setError(null);
    latest.current.ontime(null);
  }, [id, available]);

  async function load() {
    if (loading) return;
    setLoading(true);
    setError(null);
    const asked = id;
    try {
      const bytes = await meetingCall<ArrayBuffer>('meeting_audio', { id: asked });
      if (latest.current.id !== asked) return;
      setSrc(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
      latest.current.ontime(0);
    } catch (failed) {
      if (latest.current.id === asked) setError(errorText(failed));
    } finally {
      setLoading(false);
    }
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
    <Column gap="sm">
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
