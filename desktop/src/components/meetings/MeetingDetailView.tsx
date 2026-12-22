// The detail of one meeting: the head (title, when, how long, who, the menu) and, under it,
// whatever state the meeting is in (`detailState`): being recorded, being processed, to recover,
// without a transcript (and why), or ready: the Sintesi and Trascrizione tabs. It holds no data
// of its own: the shell reads the meeting and hands it in; every change goes back up through
// `onchange` with the meeting as the backend returns it, so the list stays in step.
import { useRef, useState, type ReactNode } from 'react';
import Button from '../../ui/Button';
import Icon from '../../ui/Icon';
import { Column, Page } from '../../ui/Layout';
import Note from '../../ui/Note';
import ConfirmDialog from '../../ui/ConfirmDialog';
import type { AudioPlayerHandle } from '../../ui/Transcript';
import Tabs from '../../ui/Tabs';
import { errorText } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { keepFocusInDetail } from '../../lib/meetings-focus';
import {
  MeetingError,
  meetingCall,
  type CaptureSnapshot,
  type MeetingAction,
  type MeetingDetail,
  type MeetingJob,
  type MeetingReadiness,
} from '../../lib/meetings';
import { detailState, summaryPlainText, transcriptPlainText } from '../../lib/meetings-view';
import type { CalendarEvent } from '../../lib/types';
import MeetingAudio, { hasRecording } from './MeetingAudio';
import MeetingHeader from './MeetingHeader';
import MeetingLive from './MeetingLive';
import MeetingNoTranscript from './MeetingNoTranscript';
import MeetingNotice from './MeetingNotice';
import MeetingProgress from './MeetingProgress';
import MeetingSummary from './MeetingSummary';
import MeetingTranscript from './MeetingTranscript';

type Tab = 'summary' | 'transcript';

export type MeetingDetailViewProps = {
  detail: MeetingDetail;
  readiness: MeetingReadiness;
  /** The recording as the capture bus has it. */
  live: CaptureSnapshot;
  tab: Tab;
  /** The transcript segment a search result pointed at. */
  highlight?: string | null;
  event?: CalendarEvent | null;
  ontab: (tab: Tab) => void;
  onchange: (detail: MeetingDetail) => void;
  ondeleted: () => void;
  /** Opens Settings on that section. */
  onsettings: (section: 'Meetings' | 'Assistant') => void;
  notify: (message: string, error?: boolean) => void;
};

export default function MeetingDetailView({
  detail,
  readiness,
  live,
  tab,
  highlight = null,
  event = null,
  ontab,
  onchange,
  ondeleted,
  onsettings,
  notify,
}: MeetingDetailViewProps) {
  const current = detailState(detail, { readiness });
  const [busy, setBusyState] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  // The recording, when it is being listened to: where it is (the transcript follows it) and how to move it.
  const [heard, setHeard] = useState<number | null>(null);
  const player = useRef<AudioPlayerHandle>(null);
  // Its audio deleted, the player is gone: nothing is heard any more.
  const listening = hasRecording(detail) ? heard : null;
  // `busy` and the props are read after an await (and twice in one event): as they are now.
  const busyRef = useRef(false);
  const setBusy = (value: boolean) => {
    busyRef.current = value;
    setBusyState(value);
  };
  const latest = useRef({ detail, onchange, notify });
  latest.current = { detail, onchange, notify };

  async function reread() {
    latest.current.onchange(await meetingCall<MeetingDetail>('meeting_read', { id: latest.current.detail.meeting.id }));
  }
  /**
   * One command on this meeting. It answers with the meeting; a refusal is shown, and the meeting
   * read again. `true`: it worked. `false`: it was sent and failed. `null`: nothing was sent,
   * because another command was still on its way.
   */
  async function run(command: string, args: Record<string, unknown> = {}): Promise<boolean | null> {
    if (busyRef.current) return null;
    setBusy(true);
    try {
      const result = await meetingCall<MeetingDetail | null>(command, { id: latest.current.detail.meeting.id, ...args });
      if (result?.meeting) latest.current.onchange(result);
      else await reread();
      return true;
    } catch (error) {
      const conflict = error instanceof MeetingError && error.code === 'revision_conflict';
      if (!conflict) latest.current.notify(errorText(error), true);
      // «Read again» only once it was; a failed read after a conflict is said. After another refusal, already
      // shown, the page keeps what it had.
      try {
        await reread();
        if (conflict) latest.current.notify(tr('La riunione è cambiata: l’ho riletta.', 'The meeting changed, so I read it again.'));
      } catch (failed) {
        if (conflict)
          latest.current.notify(
            tr(
              `La riunione è cambiata, ma non sono riuscito a rileggerla: ${errorText(failed)}`,
              `The meeting changed, but I could not read it again: ${errorText(failed)}`,
            ),
            true,
          );
      }
      return false;
    } finally {
      setBusy(false);
      void keepFocusInDetail();
    }
  }
  const toggle = (action: MeetingAction, done: boolean) =>
    run('meeting_toggle_action', { actionId: action.id, done, expectedRevision: latest.current.detail.revision });
  const cancel = (job: MeetingJob) => run('meeting_cancel_job', { jobId: job.id });
  const retry = (jobId: string) => run('meeting_retry_job', { jobId });
  const transcribe = () => run('meeting_transcribe_default');
  /**
   * The dialog closes once the command was sent, whatever it answered (a refusal has been shown and
   * the meeting read again by `run`). If another command was still on its way nothing was sent: the
   * dialog stays, so the press is not swallowed, and can be made again.
   */
  async function discard() {
    if ((await run('meeting_discard_audio')) !== null) {
      setDiscarding(false);
      void keepFocusInDetail();
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      latest.current.notify(tr('Copiato', 'Copied'));
    } catch {
      latest.current.notify(tr('Non sono riuscito a copiare.', 'Could not copy.'), true);
    }
  }

  const audioNote = {
    removed: tr("L'audio è stato eliminato dopo la trascrizione.", 'The audio was deleted after it was transcribed.'),
    empty_transcript: tr(
      "Trascrizione vuota: l'audio è conservato. Controlla i dispositivi in Impostazioni.",
      'Empty transcript: the audio is kept. Check your devices in Settings.',
    ),
    interrupted_capture: tr(
      "Registrazione con interruzioni: l'audio è conservato.",
      'Recording with gaps: the audio is kept.',
    ),
  };
  const ariaBusy = busy ? 'true' : undefined;

  const audio = hasRecording(detail)
    ? <MeetingAudio key={detail.meeting.id} detail={detail} player={player} ontime={setHeard} ondiscard={() => setDiscarding(true)} />
    : null;
  // Saved audio can be checked even when transcription is empty or failed.
  let head: ReactNode = audio;
  let body: ReactNode;
  if (current.kind === 'live') body = <MeetingLive detail={detail} live={live} notify={notify} onchange={onchange} />;
  else if (current.kind === 'processing') {
    const job = current.job;
    body = <MeetingProgress job={job} busy={busy} oncancel={() => void cancel(job)} />;
  } else if (current.kind === 'recover')
    body = (
      <MeetingNotice
        title={tr('La registrazione si è interrotta', 'The recording was interrupted')}
        text={tr(
          "Qamille si è chiuso mentre registravi. L'audio salvato fino a quel momento si può recuperare.",
          'Qamille closed while you were recording. The audio saved until then can be recovered.',
        )}
        note={tr('Dopo il recupero la trascrizione parte da sola.', 'After recovery the transcript starts by itself.')}
        actions={
          <Button variant="primary" aria-busy={ariaBusy} onClick={() => void run('meeting_recover')}>
            <Icon name="refresh" size={15} />
            {tr('Recupera audio', 'Recover audio')}
          </Button>
        }
      />
    );
  else if (current.kind === 'no_transcript')
    body = (
      <MeetingNoTranscript
        detail={detail}
        reason={current.reason}
        message={current.message}
        failedJob={current.failedJob}
        busy={busy}
        ontranscribe={() => void transcribe()}
        ondiscard={() => setDiscarding(true)}
        onsettings={() => onsettings('Meetings')}
      />
    );
  else {
    head = (
      <>
        {(hasRecording(detail) || current.audio) && (
          <Column gap="sm" data-meeting="audio">
            {audio}
            {current.audio && (
              <Note
                title={audioNote[current.audio]}
                actions={current.audio !== 'removed' && (
                  <Button variant="secondary" onClick={() => setDiscarding(true)}>
                    {tr('Elimina audio', 'Delete audio')}
                  </Button>
                )}
              />
            )}
          </Column>
        )}
        <Tabs
          value={tab}
          onChange={(value) => ontab(value === 'transcript' ? 'transcript' : 'summary')}
          aria-label={tr('Contenuto della riunione', 'Meeting content')}
          items={[
            { value: 'summary', label: tr('Sintesi', 'Summary') },
            { value: 'transcript', label: tr('Trascrizione', 'Transcript') },
          ]}
          ids={{ trigger: (value) => `meeting-tab-${value}`, content: (value) => `meeting-panel-${value}` }}
        />
      </>
    );
    body = (
      <>
        <Column role="tabpanel" id="meeting-panel-summary" aria-labelledby="meeting-tab-summary" hidden={tab !== 'summary'} tabIndex={0}>
          {tab === 'summary' && (
            <MeetingSummary
              detail={detail}
              view={current.summary}
              busy={busy}
              oncopy={() => void copy(summaryPlainText(detail))}
              ontoggle={(action, done) => void toggle(action, done)}
              onretry={(jobId) => void retry(jobId)}
              oncancel={(job) => void cancel(job)}
              ongenerate={() => void run('meeting_summarize_default')}
              onsettings={() => onsettings('Assistant')}
            />
          )}
        </Column>
        {/* As tall as the page leaves it: the transcript scrolls inside, and can go to the passage a search found. */}
        <Column fill role="tabpanel" id="meeting-panel-transcript" aria-labelledby="meeting-tab-transcript" hidden={tab !== 'transcript'} tabIndex={0}>
          {tab === 'transcript' && (
            <MeetingTranscript
              detail={detail}
              highlight={highlight}
              time={listening}
              onseek={listening === null ? undefined : (seconds) => player.current?.seek(seconds, true)}
              oncopy={() => void copy(transcriptPlainText(detail))}
            />
          )}
        </Column>
      </>
    );
  }

  return (
    <>
      {/* One screen: the head (the name, the audio, the tabs) stays, the body between gives way and scrolls. */}
      <Page
        fit
        data-meeting="detail"
        aria-busy={ariaBusy}
        header={
          <>
            <MeetingHeader
              detail={detail}
              event={event}
              menu={current.kind !== 'live' && current.kind !== 'processing'}
              toRecover={current.kind === 'recover'}
              notify={notify}
              onchange={onchange}
              ondeleted={ondeleted}
            />
            {head}
          </>
        }
      >
        {body}
      </Page>

      <ConfirmDialog
        open={discarding}
        onOpenChange={(open) => {
          if (!open) setDiscarding(false);
        }}
        title={tr('Eliminare l’audio di questa riunione?', 'Delete the audio of this meeting?')}
        description={tr(
          'L’audio verrà eliminato e la riunione non si potrà più trascrivere di nuovo. Non si può annullare.',
          'The audio will be deleted and the meeting can no longer be transcribed again. This cannot be undone.',
        )}
        confirmLabel={tr('Elimina audio', 'Delete audio')}
        cancelLabel={tr('Annulla', 'Cancel')}
        busy={busy}
        onConfirm={() => void discard()}
      />
    </>
  );
}
