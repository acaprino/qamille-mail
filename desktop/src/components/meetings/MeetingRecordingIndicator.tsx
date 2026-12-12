// The recording going on (or one that was interrupted and can be recovered), in the status strip of the frame (AppShell's
// `status`, under the title bar) on every page. `useRecordingCapture` is the only poller of the capture: it reads the
// status every second and publishes it on the capture bus, which the Meetings page listens to. The strip says the state,
// the time and what is safe on disk, and its button opens that meeting on the Meetings page.
import { useEffect, useRef, useState } from 'react';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { Cluster, Dot, Text } from '../../ui/Layout';
import { tr } from '../../lib/i18n';
import {
  captureActive,
  clockTime,
  emptyCapture,
  meetingCall,
  publishCapture,
  requestMeetingOpen,
  stateLabel,
  type CaptureSnapshot,
} from '../../lib/meetings';

/**
 * The capture as the strip shows it: `null` while nothing is recorded and nothing is to recover (the frame then has no
 * strip). It polls only while `enabled` (the workspace is open).
 */
export function useRecordingCapture(enabled: boolean, notify?: (message: string, error?: boolean) => void): CaptureSnapshot | null {
  const [capture, setCapture] = useState<CaptureSnapshot>(() => emptyCapture());
  // The poll reads these between awaits and in a timer: refs keep them current.
  const captureRef = useRef(capture);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let pending = false;
    let failed = false;
    let previousLiveState = '';
    let recoveryCheckedAt = 0;
    let recoveryCapture: CaptureSnapshot | null = null;
    const show = (value: CaptureSnapshot) => {
      captureRef.current = value;
      setCapture(value);
    };
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const value = await meetingCall<CaptureSnapshot>('meeting_capture_status');
        // This loop is the only poller of the capture; the Meetings page listens to what it reads.
        publishCapture(value);
        if (value.state === 'idle') {
          if (previousLiveState !== 'idle' || Date.now() - recoveryCheckedAt >= 5000) {
            recoveryCapture = await meetingCall<CaptureSnapshot | null>('meeting_interrupted_capture');
            recoveryCheckedAt = Date.now();
          }
          if (alive) show(recoveryCapture || value);
        } else {
          recoveryCapture = null;
          if (alive) show(value);
        }
        previousLiveState = value.state;
        failed = false;
      } catch {
        const current = captureRef.current;
        if (!failed && (captureActive(current) || current.state === 'interrupted'))
          notifyRef.current?.(
            tr(
              'Impossibile aggiornare lo stato della registrazione. Apri Meeting per verificare.',
              "Couldn't update the recording status. Open Meeting to check.",
            ),
            true,
          );
        failed = true;
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [enabled]);


  return enabled && (captureActive(capture) || capture.state === 'interrupted') ? capture : null;
}

export type MeetingRecordingIndicatorProps = {
  capture: CaptureSnapshot;
  onopen: () => void;
};

export default function MeetingRecordingIndicator({ capture, onopen }: MeetingRecordingIndicatorProps) {
  const interrupted = capture.state === 'interrupted';

  function openCapture() {
    if (capture.meeting_id != null)
      requestMeetingOpen({
        meeting_id: capture.meeting_id,
        title: '',
        kind: 'notes',
        text: '',
        at_ms: null,
        version: null,
        segment_id: null,
      });
    onopen();
  }

  return (
    <Cluster gap="md" wrap={false} data-meeting="recording">
      <Cluster gap="xs" wrap={false}>
        {/* What is being recorded asks for attention (the theme's second colour); an interruption is a failure. */}
        <Dot tone={interrupted ? 'danger' : 'spot'} />
        <Icon name="mic" size={14} />
        <Text variant="strong" tone={interrupted ? 'danger' : undefined}>
          {stateLabel(capture.state)}
        </Text>
      </Cluster>
      {/* The strip is a live region: the clocks change every second and are read when asked, not announced. */}
      <Text mono aria-live="off">{clockTime(capture.elapsed_ms)}</Text>
      <Text variant="muted" aria-live="off">{tr(`Su disco: ${clockTime(capture.saved_ms)}`, `On disk: ${clockTime(capture.saved_ms)}`)}</Text>
      <Button
        variant="text"
        aria-label={interrupted ? tr('Apri recupero registrazione', 'Open recording recovery') : tr('Apri registrazione', 'Open recording')}
        onClick={openCapture}
      >
        {interrupted ? tr('Apri Recupera', 'Open recovery') : tr('Apri Meeting', 'Open Meeting')}
      </Button>
    </Cluster>
  );
}
