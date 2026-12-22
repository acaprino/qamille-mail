// The Sintesi tab. With a summary: the text, the key points, the decisions and the actions (each
// one can be ticked), and "Copia". Without one it says why and what to do: the summary is being
// written (phase, bar, "Annulla"), it failed ("Riprova"), there is no assistant to write it (a
// link to Settings), or it was never asked for ("Genera sintesi"). A meeting from before the
// versions shows its own summary and key points. The page does the work; this draws and reports.
// Drawn with Sigrid's parts only: each part a Section, its words a Prose, the actions a list of tasks.
import { useEffect, useRef, useState } from 'react';
import Button from '../../ui/Button';
import Checkbox from '../../ui/Checkbox';
import Empty from '../../ui/Empty';
import Icon from '../../ui/Icon';
import { ItemList, ItemRow } from '../../ui/ItemList';
import { Cluster, Column, Section } from '../../ui/Layout';
import Note from '../../ui/Note';
import Prose from '../../ui/Prose';
import { backendText, tr } from '../../lib/i18n';
import type { MeetingAction, MeetingDetail, MeetingJob } from '../../lib/meetings';
import type { SummaryView } from '../../lib/meetings-view';
import MeetingProgress from './MeetingProgress';

export type MeetingSummaryProps = {
  detail: MeetingDetail;
  view: SummaryView;
  busy: boolean;
  oncopy: () => void;
  ontoggle: (action: MeetingAction, done: boolean) => void;
  onretry: (jobId: string) => void;
  oncancel: (job: MeetingJob) => void;
  ongenerate: () => void;
  onsettings: (section: 'Assistant') => void;
};

const who = (action: MeetingAction) => [action.owner, action.due].filter(Boolean).join(', ');

export default function MeetingSummary({
  detail,
  view,
  busy,
  oncopy,
  ontoggle,
  onretry,
  oncancel,
  ongenerate,
  onsettings,
}: MeetingSummaryProps) {
  const active = detail.active_summary ? detail.summaries.find((s) => s.id === detail.active_summary) : undefined;
  // The active version, or what a meeting from before the versions kept in its own fields.
  const text = active ? active.summary : detail.meeting.summary;
  const keyPoints = active ? active.key_points : detail.meeting.key_points;
  const decisions = active ? active.decisions.map((d) => d.text) : [];
  const actions = active ? active.actions : [];
  const oldActions = active ? [] : detail.meeting.action_items;

  // A box shows what was just pressed until the page has the answer; when the answer comes (the
  // meeting changed, or was read again after a refusal) the meeting decides, so a box can never
  // stay ticked or empty against what the meeting says. While an answer is awaited the boxes stay
  // enabled (a disabled control drops the keyboard focus for good): a press made then is kept, the
  // last one on each box wins, and they are saved one at a time, each as soon as the answer to the
  // one before is in (so each goes out with the revision that answer brought).
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const queued = useRef(new Map<string, boolean>()).current;
  function choose(action: MeetingAction, done: boolean) {
    setShown((before) => ({ ...before, [action.id]: done }));
    if (busy) queued.set(action.id, done);
    else ontoggle(action, done);
  }
  useEffect(() => {
    if (busy) return;
    for (const [id, done] of queued) {
      queued.delete(id);
      const current = actions.find((action) => action.id === id);
      // A press that changes nothing (the box is already as pressed) sends nothing; the next one does.
      if (current && current.done !== done) return ontoggle(current, done);
    }
    setShown((before) => (Object.keys(before).length ? {} : before));
    // Runs when the meeting or `busy` changes, as the Svelte effect did; the rest is read as it is now.
  }, [detail, busy]);

  /** What the failed job said, or the plain words when it said nothing (a job cancelled by hand). */
  let failure = '';
  if (view.kind === 'failed') {
    if (view.message.trim()) failure = backendText(view.message);
    else {
      const cancelled = detail.jobs.find((job) => job.id === view.jobId)?.state === 'cancelled';
      failure = cancelled
        ? tr('La sintesi è stata annullata.', 'The summary was cancelled.')
        : tr('La sintesi non è riuscita.', 'The summary did not work.');
    }
  }
  const ariaBusy = busy ? 'true' : undefined;

  if (view.kind === 'text')
    return (
      // A page of reading: each part under its own heading, the words on Sigrid's reading scale.
      <Column width="prose" gap="lg">
        <Cluster justify="end">
          <Button variant="secondary" onClick={oncopy}>
            <Icon name="copy" size={15} />
            {tr('Copia', 'Copy')}
          </Button>
        </Cluster>
        {text.trim() && (
          <Section level={3} icon={<Icon name="spark" size={16} />} title={tr('In breve', 'In brief')}>
            <Prose>
              <p>{text}</p>
            </Prose>
          </Section>
        )}
        {keyPoints.length > 0 && (
          <Section level={3} icon={<Icon name="list" size={16} />} title={tr('Punti chiave', 'Key points')}>
            <Prose>
              <ul>
                {keyPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </Prose>
          </Section>
        )}
        {decisions.length > 0 && (
          <Section level={3} icon={<Icon name="pin" size={16} />} title={tr('Decisioni', 'Decisions')}>
            <Prose>
              <ul>
                {decisions.map((decision, i) => (
                  <li key={i}>{decision}</li>
                ))}
              </ul>
            </Prose>
          </Section>
        )}
        {actions.length > 0 ? (
          <Section level={3} icon={<Icon name="task" size={16} />} title={tr('Azioni', 'Actions')}>
            {/* A task list: the box ticks it, and so does a press on the row. Not `flush`: the page scrolls right at
                its edge, and rows wider than it give it a horizontal scrollbar. */}
            <ItemList aria-label={tr('Azioni', 'Actions')}>
              {actions.map((action) => {
                const done = shown[action.id] ?? action.done;
                return (
                  <ItemRow
                    key={action.id}
                    wrapTitle
                    title={action.text}
                    description={who(action) || undefined}
                    done={done}
                    onClick={() => choose(action, !done)}
                    control={
                      <Checkbox
                        checked={done}
                        aria-label={tr(`Fatta: ${action.text}`, `Done: ${action.text}`)}
                        onChange={(next) => choose(action, next)}
                      />
                    }
                  />
                );
              })}
            </ItemList>
          </Section>
        ) : oldActions.length > 0 ? (
          <Section level={3} icon={<Icon name="task" size={16} />} title={tr('Azioni', 'Actions')}>
            <Prose>
              <ul>
                {oldActions.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </Prose>
          </Section>
        ) : null}
      </Column>
    );
  if (view.kind === 'pending')
    return <MeetingProgress job={view.job} compact busy={busy} oncancel={() => oncancel(view.job)} />;
  if (view.kind === 'failed')
    return (
      <Column width="prose">
        <Note
          tone="error"
          title={failure}
          actions={
            <Button variant="secondary" aria-busy={ariaBusy} onClick={() => onretry(view.jobId)}>
              <Icon name="refresh" size={15} />
              {tr('Riprova', 'Try again')}
            </Button>
          }
        />
      </Column>
    );
  if (view.kind === 'ai_missing')
    return (
      <Column width="prose">
        <Note
          tone="info"
          title={tr('Configura un assistente per avere la sintesi.', 'Set up an assistant to get the summary.')}
          actions={
            <Button variant="secondary" onClick={() => onsettings('Assistant')}>
              <Icon name="settings" size={15} />
              {tr('Apri Impostazioni', 'Open Settings')}
            </Button>
          }
        />
      </Column>
    );
  return (
    <Empty
      icon={<Icon name="spark" size={16} />}
      title={tr('Questa riunione non ha ancora una sintesi.', 'This meeting has no summary yet.')}
      action={
        <Button variant="primary" aria-busy={ariaBusy} onClick={ongenerate}>
          <Icon name="spark" size={15} />
          {tr('Genera sintesi', 'Generate summary')}
        </Button>
      }
    />
  );
}
