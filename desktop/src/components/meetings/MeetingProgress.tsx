// A job that is running: what it is doing, how far it is, and "Annulla". Nothing else. In the
// page it replaces the tabs (the first transcription), as Sigrid's Empty; `compact` is the same thing inside the
// Sintesi tab, as a Note, while the transcript next to it stays readable. It draws what the meeting says
// now; the page re-reads the meeting, this does not ask for anything. The block fades in and the
// bar grows with a spring (no movement under prefers-reduced-motion).
import Button from '../../ui/Button';
import Note from '../../ui/Note';
import Progress from '../../ui/Progress';
import { Heading, Text } from '../../ui/Layout';
import { useAppear } from '../../ui/motion';
import { tr } from '../../lib/i18n';
import type { MeetingJob } from '../../lib/meetings';
import MeetingNotice from './MeetingNotice';

export type MeetingProgressProps = {
  job: MeetingJob;
  compact?: boolean;
  busy?: boolean;
  oncancel: () => void;
};

export default function MeetingProgress({ job, compact = false, busy = false, oncancel }: MeetingProgressProps) {
  const appear = useAppear();
  const transcribing = job.kind === 'transcribe';
  const heading = transcribing
    ? tr('Sto trascrivendo la riunione', 'Transcribing the meeting')
    : tr('Sto scrivendo la sintesi', 'Writing the summary');
  /** The same words as the row of the list. */
  const phase = transcribing
    ? tr(`Trascrizione ${job.progress}%`, `Transcribing ${job.progress}%`)
    : tr('Sintesi…', 'Summarizing…');
  const name = transcribing ? tr('Trascrizione', 'Transcription') : tr('Sintesi', 'Summary');

  const bar = <Progress value={job.progress} aria-label={name} size="sm" />;
  const cancel = (
    <Button variant="secondary" aria-busy={busy ? 'true' : undefined} onClick={oncancel}>
      {tr('Annulla', 'Cancel')}
    </Button>
  );
  const status = (
    <Text as="p" variant="soft">
      {phase}
    </Text>
  );

  return compact ? (
    <Note
      ref={appear}
      title={
        <Heading level={3} size="small">
          {heading}
        </Heading>
      }
      actions={cancel}
    >
      {status}
      {bar}
    </Note>
  ) : (
    <MeetingNotice title={heading} actions={cancel}>
      {status}
      {bar}
      <Text as="p" variant="note">
        {tr('Puoi lasciare la pagina: il lavoro continua.', 'You can leave the page: the work goes on.')}
      </Text>
    </MeetingNotice>
  );
}
