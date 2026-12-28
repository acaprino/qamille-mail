// The rules a person makes from a message (specification of 27 December 2026, section 5) as the editor and the settings show
// them: the fields of the editor, and the words for a rule and for how it went. What a rule may ask for, and what it does, is
// the backend's (`app/src/domain/message_rule.rs`). Pure: the language comes in as `tr`, because plain Node cannot load `i18n.ts`.
import type { EmailSummary, MailRule, RuleAction, RuleCondition, RuleTally } from './types';

type Tr = (italian: string, english: string) => string;

/** A condition is a field with something in it. `files`: whatever they are, some, or one with a name. */
export type RuleFields = { from: string; to: string; subject: string; files: '' | 'some' | 'named'; fileName: string };
/** A rule in the editor: until the person chooses, it has no action. */
export type RuleDraft = Omit<MailRule, 'action' | 'conditions'> & { fields: RuleFields; action: RuleAction | null };

/** The rule the editor opens with: the mailbox and the sender of the message, and no action. */
export const ruleFrom = (message: Pick<EmailSummary, 'account_id' | 'from_addr'>): RuleDraft => ({
  id: 0,
  revision: 0,
  account_id: message.account_id,
  all: true,
  fields: { from: message.from_addr, to: '', subject: '', files: '', fileName: '' },
  action: null,
  enabled: true,
});
export function draftOf({ id, revision, account_id, all, conditions, action, enabled }: MailRule): RuleDraft {
  const value = (kind: RuleCondition['kind']) => conditions.flatMap((one) => (one.kind === kind && 'value' in one ? [one.value] : []))[0];
  const fileName = value('attachment_name');
  const files = fileName !== undefined ? 'named' : conditions.some((one) => one.kind === 'attachment') ? 'some' : '';
  return {
    id, revision, account_id, all, action, enabled,
    fields: { from: value('from') ?? '', to: value('to') ?? '', subject: value('subject') ?? '', files, fileName: fileName ?? '' },
  };
}
/** The rule the backend takes; `null` until the action is chosen. */
export function ruleOf({ fields, action, ...rest }: RuleDraft): MailRule | null {
  if (!action) return null;
  const conditions: RuleCondition[] = [];
  for (const kind of ['from', 'to', 'subject'] as const) if (fields[kind].trim()) conditions.push({ kind, value: fields[kind].trim() });
  if (fields.files === 'some') conditions.push({ kind: 'attachment' });
  if (fields.files === 'named') conditions.push({ kind: 'attachment_name', value: fields.fileName.trim() });
  return { ...rest, action, conditions };
}

function conditionText(condition: RuleCondition, tr: Tr): string {
  switch (condition.kind) {
    case 'from':
      return tr(`da ${condition.value}`, `from ${condition.value}`);
    case 'to':
      return tr(`a ${condition.value}`, `to ${condition.value}`);
    case 'subject':
      return tr(`oggetto con «${condition.value}»`, `subject with “${condition.value}”`);
    case 'attachment':
      return tr('con allegati', 'with attachments');
    case 'attachment_name':
      return tr(`allegato con nome «${condition.value}»`, `attachment named “${condition.value}”`);
  }
}
/** «Da maria@example.com e oggetto con «preventivo»». */
export function conditionsText({ conditions, all }: Pick<MailRule, 'conditions' | 'all'>, tr: Tr): string {
  const text = conditions.map((condition) => conditionText(condition, tr)).join(all ? tr(' e ', ' and ') : tr(' oppure ', ' or '));
  return text.charAt(0).toUpperCase() + text.slice(1);
}
export function actionText(action: RuleAction, tr: Tr): string {
  if (action.kind === 'label') return tr(`Applica l’etichetta «${action.label}»`, `Apply the label “${action.label}”`);
  return action.kind === 'seen' ? tr('Segna come letto', 'Mark as read') : tr('Archivia', 'Archive');
}
/** «riusciti 12, da fare 3»: only what there is, and in words that also stand for one. */
export function tallyText(tally: RuleTally, tr: Tr): string {
  return [
    [tally.done, tr('riusciti', 'done')],
    [tally.already, tr('già a posto', 'already fine')],
    [tally.pending, tr('da fare', 'to do')],
    [tally.failed, tr('non riusciti', 'failed')],
    [tally.cancelled, tr('lasciati stare', 'left alone')],
    [tally.undone, tr('annullati', 'undone')],
  ].filter(([count]) => count).map(([count, words]) => `${words} ${count}`).join(', ');
}
/** What taking back the changes of a rule is about, before the person confirms it. */
export function undoText({ done, former }: Pick<RuleTally, 'done' | 'former'>, tr: Tr): string {
  const about = done === 1
    ? tr('Riguarda 1 messaggio, se è ancora come lo ha lasciato la regola.', 'It is about 1 message, if it still is as the rule left it.')
    : tr(`Riguarda ${done} messaggi, quelli ancora come li ha lasciati la regola.`, `It is about ${done} messages, those that still are as the rule left them.`);
  return former ? `${about} ${tr(`Cambiati con l’azione che la regola aveva prima: ${former}.`, `Changed with the action the rule had before: ${former}.`)}` : about;
}
