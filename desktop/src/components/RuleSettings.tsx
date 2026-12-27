// Settings → Mail → Rules: the rules in the order in which they decide, whether each is on, and how it went with the mail that
// arrived and with its last application to earlier mail (`application/message_rules.rs`). `version` moves when the backend
// says that any of it changed.
import { useEffect, useRef, useState } from 'react';
import { call, errorText } from '../lib/api';
import { backendText, tr } from '../lib/i18n';
import { actionText, conditionsText, draftOf, tallyText } from '../lib/mail-rules';
import type { RuleEntry, RuleTally, Workspace } from '../lib/types';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import Icon from '../ui/Icon';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Column, Heading, Text } from '../ui/Layout';
import Menu, { type MenuItem } from '../ui/Menu';
import Note from '../ui/Note';
import Switch from '../ui/Switch';
import RuleDialog from './RuleDialog';

type Props = { workspace: Workspace; version: number; notify: (message: string, error?: boolean) => void };
/** What asks for a confirmation: deleting a rule, or taking back what it changed in a run. */
type Asked = { rule: RuleEntry; undo?: RuleTally };

export default function RuleSettings({ workspace, version, notify }: Props) {
  const [rules, setRules] = useState<RuleEntry[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ rule: RuleEntry; apply: boolean } | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const reading = useRef(0);

  async function read() {
    const request = ++reading.current;
    try {
      const now = await call<RuleEntry[]>('list_rules');
      if (request === reading.current) setRules(now);
    } catch (failure) {
      if (request === reading.current) setError(errorText(failure));
    }
  }
  useEffect(() => {
    void read();
  }, [version]);
  async function change(command: string, ...each: Record<string, unknown>[]) {
    setBusy(true);
    setError('');
    try {
      for (const args of each) await call(command, args);
    } catch (failure) {
      setError(errorText(failure));
    }
    // Also after a refusal: something else changed them, and the list shows what they are now.
    await read();
    setBusy(false);
  }
  function move(rule: RuleEntry, by: number) {
    const ids = (rules ?? []).map(({ id }) => id);
    const from = ids.indexOf(rule.id);
    ids.splice(from + by, 0, ...ids.splice(from, 1));
    void change('order_rules', { ids });
  }
  function edit(rule: RuleEntry, apply = false) {
    opener.current = document.activeElement as HTMLElement;
    setOpen({ rule, apply });
  }
  function confirmed({ rule, undo }: Asked) {
    setAsked(null);
    void (undo ? change('undo_rule', { id: rule.id, run: undo.run }) : change('delete_rule', { id: rule.id, revision: rule.revision }));
  }

  const row = (rule: RuleEntry, index: number, all: RuleEntry[]) => {
    const name = tr(`Regola ${index + 1}`, `Rule ${index + 1}`);
    const runs = [rule.arrivals, rule.run].filter((tally): tally is RuleTally => !!tally);
    const failed = runs.filter((tally) => tally.failed);
    const commands: MenuItem[] = [
      { value: 'edit', label: tr('Modifica…', 'Edit…'), onSelect: () => edit(rule) },
      { value: 'apply', label: tr('Applica alla posta precedente…', 'Apply to earlier mail…'), disabled: !rule.enabled || !!rule.problem || !!rule.run?.pending, onSelect: () => edit(rule, true) },
      ...(rule.arrivals.done ? [{ value: 'undo-new', group: 'undo', label: tr('Annulla sulla posta arrivata…', 'Undo on the mail that arrived…'), onSelect: () => setAsked({ rule, undo: rule.arrivals }) }] : []),
      ...(rule.run?.done ? [{ value: 'undo-run', group: 'undo', label: tr('Annulla sulla posta precedente…', 'Undo on earlier mail…'), onSelect: () => setAsked({ rule, undo: rule.run! }) }] : []),
      { value: 'up', group: 'order', label: tr('Sposta su', 'Move up'), icon: 'up', disabled: !index, onSelect: () => move(rule, -1) },
      { value: 'down', group: 'order', label: tr('Sposta giù', 'Move down'), icon: 'down', disabled: index === all.length - 1, onSelect: () => move(rule, 1) },
      { value: 'delete', label: tr('Elimina…', 'Delete…'), destructive: true, onSelect: () => setAsked({ rule }) },
    ];
    return (
      <ItemRow
        key={rule.id}
        plain
        title={`${index + 1}. ${conditionsText(rule, tr)}`}
        description={[actionText(rule.action, tr), workspace.accounts.find(({ id }) => id === rule.account_id)?.email].filter(Boolean).join(' · ')}
        facts={[
          rule.problem && backendText(rule.problem),
          rule.arrivals.total && `${tr('Posta arrivata', 'Mail that arrived')}: ${tallyText(rule.arrivals, tr)}`,
          rule.run && `${tr('Posta precedente', 'Earlier mail')}: ${tallyText(rule.run, tr)}`,
          ...runs.map(({ error: reason }) => reason && backendText(reason)),
        ].flatMap((text) => (text ? [{ text }] : []))}
        contextualActions={false}
        actions={
          <>
            {rule.run?.pending ? (
              <Button variant="secondary" disabled={busy} onClick={() => void change('stop_rule', { id: rule.id, run: rule.run!.run })}>{tr('Interrompi', 'Stop')}</Button>
            ) : failed.length > 0 && rule.enabled && (
              <Button variant="secondary" disabled={busy} onClick={() => void change('retry_rule', ...failed.map(({ run }) => ({ id: rule.id, run })))}>{tr('Riprova', 'Try again')}</Button>
            )}
            <Switch
              aria-label={tr(`${name} attiva`, `${name} on`)}
              checked={rule.enabled}
              disabled={busy}
              onChange={(enabled) => void change('enable_rule', { id: rule.id, revision: rule.revision, enabled })}
            />
            <Menu
              label={tr(`Azioni per la regola ${index + 1}`, `Actions for rule ${index + 1}`)}
              tip={tr('Altre azioni', 'More actions')}
              items={commands}
              trigger={<Button variant="icon" disabled={busy} aria-label={tr(`Azioni per la regola ${index + 1}`, `Actions for rule ${index + 1}`)}><Icon name="more" size={16} /></Button>}
            />
          </>
        }
      />
    );
  };

  return (
    <>
      <Heading level={2}>{tr('Regole', 'Rules')}</Heading>
      <Column gap="lg">
        <Text as="p" variant="muted">
          {tr(
            'Agiscono sulla posta che arriva su questo computer. Per ogni messaggio decide la prima regola attiva che corrisponde.',
            'They act on the mail that arrives on this computer. The first active rule that matches a message decides it.',
          )}
        </Text>
        {error && <Note tone="error" title={error} />}
        {rules?.length ? (
          <ItemList aria-label={tr('Regole', 'Rules')}>{rules.map(row)}</ItemList>
        ) : rules && (
          <Text variant="muted">
            {tr(
              'Non c’è ancora una regola. Fai clic destro su un messaggio e scegli «Crea regola».',
              'There are no rules yet. Right-click a message and choose “Create rule”.',
            )}
          </Text>
        )}
      </Column>
      {open && (
        <RuleDialog key={open.rule.id} rule={draftOf(open.rule)} apply={open.apply} workspace={workspace} opener={opener} notify={notify} onclose={() => setOpen(null)} />
      )}
      {asked && (
        <ConfirmDialog
          open
          destructive={!asked.undo}
          onOpenChange={(shown) => { if (!shown) setAsked(null); }}
          title={asked.undo ? tr('Annullare le modifiche della regola?', 'Undo the changes of the rule?') : tr('Eliminare la regola?', 'Delete the rule?')}
          description={asked.undo
            ? asked.undo.done === 1
              ? tr('Riguarda 1 messaggio, se è ancora come lo ha lasciato la regola.', 'It is about 1 message, if it still is as the rule left it.')
              : tr(`Riguarda ${asked.undo.done} messaggi, quelli ancora come li ha lasciati la regola.`, `It is about ${asked.undo.done} messages, those that still are as the rule left them.`)
            : tr('I messaggi già cambiati restano come sono.', 'The messages it already changed stay as they are.')}
          confirmLabel={asked.undo ? tr('Annulla le modifiche', 'Undo the changes') : tr('Elimina', 'Delete')}
          cancelLabel={asked.undo ? tr('Lascia così', 'Leave them') : undefined}
          onConfirm={() => confirmed(asked)}
        />
      )}
    </>
  );
}
