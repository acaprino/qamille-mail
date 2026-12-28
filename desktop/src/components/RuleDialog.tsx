// A rule on the mail of one mailbox (specification of 27 December 2026, section 5): the editor, with the messages of this
// computer it would act on, then its application to them. «Salva regola» is for the mail that arrives from now on; the
// earlier mail changes only after a second confirmation, that says how many messages. The backend evaluates, keeps and
// refuses (`application/message_rules.rs`): a preview writes nothing and asks nothing of the provider.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { accountHex } from '../lib/account-color';
import { call, CommandError, errorText } from '../lib/api';
import { folderLabel, tr } from '../lib/i18n';
import { actionText, conditionsText, draftOf, ruleOf, type RuleDraft, type RuleFields } from '../lib/mail-rules';
import { formatDateTime } from '../lib/regional';
import type { MailRule, RuleAction, RuleEffect, RuleEntry, RulePreview, RulePreviewRow, Workspace } from '../lib/types';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import Dialog from '../ui/Dialog';
import { FieldGroup, FieldRow } from '../ui/Field';
import { Input } from '../ui/Input';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Column, Heading, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Select from '../ui/Select';
import Tabs from '../ui/Tabs';
import { Toolbar, ToolbarPager } from '../ui/Toolbar';

export type RuleDialogProps = {
  /** The rule to write or change; with `apply`, a kept one to apply to the earlier mail. */
  rule: RuleDraft;
  apply?: boolean;
  workspace: Workspace;
  opener: RefObject<HTMLElement | null>;
  notify: (message: string, error?: boolean) => void;
  onclose: () => void;
};

/** `PAGE` in application/message_rules.rs. */
const PAGE = 50;
const messages = (count: number) => (count === 1 ? tr('1 messaggio', '1 message') : tr(`${count} messaggi`, `${count} messages`));
const EFFECTS: RuleEffect[] = ['change', 'already', 'preempted', 'unknown', 'excluded'];
function effectWords(effect: RuleEffect): { label: string; note: string } {
  switch (effect) {
    case 'change':
      return { label: tr('Cambiano', 'Change'), note: tr('La regola agirebbe su questi messaggi.', 'The rule would act on these messages.') };
    case 'already':
      return { label: tr('Già a posto', 'Already fine'), note: tr('Questi messaggi sono già come li lascerebbe la regola.', 'These messages already are as the rule would leave them.') };
    case 'preempted':
      return { label: tr('Di un’altra regola', 'Another rule'), note: tr('Una regola più in alto corrisponde già, e decide lei.', 'A rule above this one matches already, and decides.') };
    case 'unknown':
      return { label: tr('Da verificare', 'Not known'), note: tr('Su questo computer mancano i dati per decidere, come gli allegati. La regola lascia stare questi messaggi.', 'This computer lacks what is needed to decide, such as the attachments. The rule leaves these messages alone.') };
    case 'excluded':
      return { label: tr('Esclusi', 'Left out'), note: tr('Le regole non toccano le ricevute PEC, la posta inviata, il cestino e lo spam.', 'Rules never touch PEC receipts, sent mail, the trash and the junk mail.') };
  }
}

export default function RuleDialog({ rule, apply = false, workspace, opener, notify, onclose }: RuleDialogProps) {
  const { accounts } = workspace;
  const [draft, setDraft] = useState(rule);
  // Kept by the backend: what is left is to apply it to the earlier mail.
  const [kept, setKept] = useState<MailRule | null>(() => (apply ? ruleOf(rule) : null));
  const [preview, setPreview] = useState<{ counts: RulePreview; order: number[] } | null>(null);
  const [error, setError] = useState('');
  const [changed, setChanged] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const asked = ruleOf(draft);
  const count = preview?.counts.change ?? 0;

  function edit(change: Partial<RuleDraft>) {
    setDraft((now) => ({ ...now, ...change }));
    // It was about the rule as it stood.
    setPreview(null);
  }
  const field = (change: Partial<RuleFields>) => edit({ fields: { ...draft.fields, ...change } });
  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (failure) {
      setError(errorText(failure));
      setChanged(failure instanceof CommandError && failure.code === 'revision_conflict');
    }
    setBusy(false);
  }
  async function look(at: MailRule) {
    const counts = await call<RulePreview>('preview_rule', { rule: at });
    setPreview({ counts, order: (await call<RuleEntry[]>('list_rules')).map(({ id }) => id) });
    return counts;
  }
  useEffect(() => {
    if (kept) void run(async () => void (await look(kept)));
    // Once, for a rule opened to be applied.
  }, []);
  const save = (at: MailRule) => run(async () => {
    const saved = await call<MailRule>('save_rule', { rule: at });
    // From here the rule is kept, whatever becomes of the preview.
    setDraft(draftOf(saved));
    setKept(saved);
    setPreview(null);
    if (saved.enabled && (await look(saved)).change) return;
    notify(saved.enabled
      ? tr('Regola salvata. Vale per la posta che arriva da ora.', 'Rule saved. It is for the mail that arrives from now on.')
      : tr('Regola salvata. È spenta: agisce da quando la riaccendi.', 'Rule saved. It is off: it acts from when you turn it on again.'));
    onclose();
  });
  const applyTo = (at: MailRule, token: number) => run(async () => {
    setConfirming(false);
    try {
      const started = await call<number>('apply_rule', { token });
      notify(tr(`Regola avviata su ${messages(started)}. Gli esiti sono in Impostazioni, Regole.`, `Rule started on ${messages(started)}. The outcome is in Settings, Rules.`));
      onclose();
    } catch (failure) {
      // What the person saw is no longer so: the new list, and another confirmation.
      if (failure instanceof CommandError && failure.code === 'rule_preview_changed') await look(at);
      throw failure;
    }
  });
  const reload = () => run(async () => {
    const now = (await call<RuleEntry[]>('list_rules')).find(({ id }) => id === draft.id);
    if (!now) return onclose();
    setChanged(false);
    edit(draftOf(now));
  });

  const account = accounts.find(({ id }) => id === draft.account_id);
  const labels = draft.action?.kind === 'label' && draft.action.label ? [...new Set([...workspace.labels, draft.action.label])] : workspace.labels;
  return (
    <>
      <Dialog
        open
        width="lg"
        restoreFocusTo={opener}
        onOpenChange={(open) => { if (!open && !busy) onclose(); }}
        title={kept ? tr('Applica alla posta precedente', 'Apply to earlier mail') : draft.id ? tr('Modifica regola', 'Edit rule') : tr('Crea regola', 'Create rule')}
        description={kept
          ? tr('La regola è salvata e vale per la posta che arriva da ora. Puoi applicarla anche ai messaggi qui sotto.', 'The rule is saved and is for the mail that arrives from now on. You can apply it to the messages below too.')
          : draft.enabled
            ? tr('Vale su questo computer, per la posta che arriva da quando la salvi.', 'It works on this computer, for the mail that arrives after you save it.')
            : tr('È spenta: salvarla non la riaccende.', 'It is off: saving it does not turn it on.')}
        footer={kept ? <>
          <Button variant="text" disabled={busy} onClick={onclose}>{tr('Chiudi', 'Close')}</Button>
          <Button variant="primary" loading={busy} disabled={!count} onClick={() => setConfirming(true)}>
            {tr('Applica ai messaggi in anteprima', 'Apply to the messages in the preview')}
          </Button>
        </> : <>
          <Button variant="text" disabled={busy} onClick={onclose}>{tr('Annulla', 'Cancel')}</Button>
          <Button variant="secondary" disabled={busy || !asked || changed} onClick={() => asked && void run(async () => void (await look(asked)))}>{tr('Anteprima', 'Preview')}</Button>
          <Button variant="primary" loading={busy} disabled={!asked || changed} onClick={() => asked && void save(asked)}>{tr('Salva regola', 'Save rule')}</Button>
        </>}
      >
        <Column gap="lg">
          {error && (
            <Note tone="error" title={error} actions={changed && (
              <Button variant="secondary" disabled={busy} onClick={() => void reload()}>{tr('Ricarica', 'Reload')}</Button>
            )} />
          )}
          {kept ? (
            <Column gap="xs">
              <Text variant="strong">{conditionsText(kept, tr)}</Text>
              <Text variant="muted">{[actionText(kept.action, tr), account?.email].filter(Boolean).join(' · ')}</Text>
            </Column>
          ) : (
            <FieldGroup variant="quiet" aria-label={tr('Regola', 'Rule')}>
              <FieldRow label={tr('Casella', 'Mailbox')} layout="stack">
                <Select
                  value={account ? String(account.id) : ''}
                  placeholder={tr('Scegli una casella', 'Choose a mailbox')}
                  disabled={busy}
                  items={accounts.map((one) => ({ value: String(one.id), label: one.email,
                    mark: <Avatar name={one.name || one.email} color={accountHex(one.color)} size="xs" decorative /> }))}
                  onChange={(id) => edit({ account_id: Number(id) })}
                />
              </FieldRow>
              <FieldRow label={tr('Mittente', 'Sender')} layout="stack" help={tr('L’indirizzo intero. Un campo vuoto non conta.', 'The whole address. An empty field does not count.')}>
                <Input value={draft.fields.from} disabled={busy} autoComplete="off" spellCheck={false} onChange={(event) => field({ from: event.target.value })} />
              </FieldRow>
              <FieldRow label={tr('Destinatario', 'Recipient')} layout="stack" help={tr('L’indirizzo intero, anche in copia.', 'The whole address, also in copy.')}>
                <Input value={draft.fields.to} disabled={busy} autoComplete="off" spellCheck={false} onChange={(event) => field({ to: event.target.value })} />
              </FieldRow>
              <FieldRow label={tr('Oggetto contiene', 'Subject contains')} layout="stack">
                <Input value={draft.fields.subject} disabled={busy} autoComplete="off" onChange={(event) => field({ subject: event.target.value })} />
              </FieldRow>
              <FieldRow label={tr('Allegati', 'Attachments')} layout="stack">
                <Select
                  value={draft.fields.files}
                  disabled={busy}
                  items={[
                    { value: '', label: tr('Con o senza', 'With or without') },
                    { value: 'some', label: tr('Con allegati', 'With attachments') },
                    { value: 'named', label: tr('Con un allegato il cui nome contiene…', 'With an attachment whose name contains…') },
                  ]}
                  onChange={(files) => field({ files: files as RuleFields['files'] })}
                />
              </FieldRow>
              {draft.fields.files === 'named' && (
                <FieldRow label={tr('Nome dell’allegato', 'Name of the attachment')} layout="stack">
                  <Input value={draft.fields.fileName} disabled={busy} autoComplete="off" spellCheck={false} onChange={(event) => field({ fileName: event.target.value })} />
                </FieldRow>
              )}
              <FieldRow label={tr('Vale quando il messaggio soddisfa', 'It matches when the message meets')} layout="stack">
                <Select
                  value={draft.all ? 'all' : 'any'}
                  disabled={busy}
                  items={[
                    { value: 'all', label: tr('Tutte le condizioni', 'Every condition') },
                    { value: 'any', label: tr('Almeno una condizione', 'At least one condition') },
                  ]}
                  onChange={(value) => edit({ all: value === 'all' })}
                />
              </FieldRow>
              <FieldRow label={tr('Azione', 'Action')} layout="stack" required>
                <Select
                  value={draft.action?.kind ?? ''}
                  placeholder={tr('Scegli che cosa fare', 'Choose what to do')}
                  disabled={busy}
                  items={[
                    { value: 'label', label: tr('Applica etichetta', 'Apply label') },
                    { value: 'seen', label: tr('Segna come letto', 'Mark as read') },
                    { value: 'archive', label: tr('Archivia', 'Archive') },
                  ]}
                  onChange={(kind) => edit({ action: (kind === 'label' ? { kind, label: '' } : { kind }) as RuleAction })}
                />
              </FieldRow>
              {draft.action?.kind === 'label' && (
                <FieldRow label={tr('Etichetta', 'Label')} layout="stack" required
                  help={labels.length ? undefined : tr('Non c’è ancora un’etichetta: aggiungine una a un messaggio.', 'There is no label yet: add one to a message.')}>
                  <Select
                    value={draft.action.label}
                    placeholder={tr('Scegli un’etichetta', 'Choose a label')}
                    disabled={busy || !labels.length}
                    items={labels.map((label) => ({ value: label, label }))}
                    onChange={(label) => edit({ action: { kind: 'label', label } })}
                  />
                </FieldRow>
              )}
            </FieldGroup>
          )}
          {preview && <Messages key={preview.counts.token} counts={preview.counts} order={preview.order} />}
        </Column>
      </Dialog>
      {kept && preview && confirming && (
        <ConfirmDialog
          open
          destructive={false}
          onOpenChange={(open) => { if (!open) setConfirming(false); }}
          title={tr(`Applicare la regola a ${messages(count)}?`, `Apply the rule to ${messages(count)}?`)}
          description={tr(`${actionText(kept.action, tr)}. Nessun altro messaggio cambia, e puoi annullare da Impostazioni, Regole.`, `${actionText(kept.action, tr)}. No other message changes, and you can undo it from Settings, Rules.`)}
          confirmLabel={tr('Applica', 'Apply')}
          onConfirm={() => void applyTo(kept, preview.counts.token)}
        />
      )}
    </>
  );
}

/** How many messages of this computer the rule matches and what it would do to them, a page at a time. */
function Messages({ counts, order }: { counts: RulePreview; order: number[] }) {
  const shown = EFFECTS.filter((effect) => effect === 'change' || counts[effect]);
  const heading = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState<{ effect: RuleEffect; page: number }>({ effect: 'change', page: 0 });
  const [rows, setRows] = useState<RulePreviewRow[]>([]);
  const [error, setError] = useState('');
  const { label, note } = effectWords(view.effect);
  const total = EFFECTS.reduce((sum, effect) => sum + counts[effect], 0);
  useEffect(() => {
    let live = true;
    void call<RulePreviewRow[]>('preview_rule_rows', { token: counts.token, effect: view.effect, offset: view.page * PAGE })
      .then((read) => { if (live) { setRows(read); setError(''); } })
      .catch((failure) => { if (live) { setRows([]); setError(errorText(failure)); } });
    return () => {
      live = false;
    };
  }, [counts.token, view]);
  // It stands under the fields: the person who asked for it is taken there. In braces: a recent Chromium answers a scroll with
  // a promise, that React would call as the clean-up of the effect, and the whole app would go.
  useEffect(() => {
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <Column as="section" gap="sm" aria-label={tr('Anteprima', 'Preview')}>
      <Heading level={3} ref={heading}>{tr('Anteprima', 'Preview')}</Heading>
      <Text role="status" variant="muted">
        {total
          ? tr(`Su questo computer corrispondono ${messages(total)}. Cambierebbero: ${counts.change}.`, `On this computer ${messages(total)} match. The rule would change ${counts.change}.`)
          : tr('Nessun messaggio di questo computer corrisponde.', 'No message of this computer matches.')}
      </Text>
      {total > 0 && <>
        <Tabs
          aria-label={tr('Che cosa farebbe la regola', 'What the rule would do')}
          value={view.effect}
          onChange={(effect) => setView({ effect: effect as RuleEffect, page: 0 })}
          items={shown.map((effect) => ({ value: effect, label: effectWords(effect).label, count: counts[effect] }))}
        />
        <Text variant="note">{note}</Text>
        {error && <Note tone="error" title={error} />}
        <ItemList aria-label={label}>
          {rows.map((row) => (
            <ItemRow
              key={row.id}
              plain
              title={row.subject || tr('Senza oggetto', 'No subject')}
              description={[row.from, folderLabel(row.folder), row.by !== null && order.includes(row.by) && tr(`regola ${order.indexOf(row.by) + 1}`, `rule ${order.indexOf(row.by) + 1}`)].filter(Boolean).join(' · ')}
              meta={formatDateTime(row.date, { dateStyle: 'medium' })}
            />
          ))}
        </ItemList>
        {counts[view.effect] > PAGE && (
          <Toolbar aria-label={tr('Pagine dei messaggi', 'Pages of the messages')}>
            <ToolbarPager
              position={view.page + 1}
              total={Math.ceil(counts[view.effect] / PAGE)}
              onPrevious={() => setView({ ...view, page: view.page - 1 })}
              onNext={() => setView({ ...view, page: view.page + 1 })}
              previousLabel={tr('Messaggi precedenti', 'Previous messages')}
              nextLabel={tr('Messaggi successivi', 'Next messages')}
            />
          </Toolbar>
        )}
      </>}
    </Column>
  );
}
