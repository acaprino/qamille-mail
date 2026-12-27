// Browser-only stand-in for the Rust RuleService over the sample mail: enough of `app/src/domain/message_rule.rs` to see the
// editor, the preview and the settings. Every action succeeds at once, and the sample mailboxes receive nothing.
import type { MailRule, RuleEffect, RuleEntry, RulePreview, RuleTally, Store } from './types';

type Sample = Store['emails'][number];
type Kept = MailRule & { run: (RuleTally & { ids: number[] }) | null };
let rules: Kept[] = [];
let nextId = 0;
let token = 0;
let seen: { rule: MailRule; found: { id: number; effect: RuleEffect; by: number | null }[] } | null = null;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const within = (text: string, words: string) => words.toLowerCase().split(/\s+/).every((word) => text.toLowerCase().includes(word));
const empty = (run: number): RuleTally => ({ run, total: 0, done: 0, former: 0, already: 0, pending: 0, failed: 0, cancelled: 0, undone: 0, error: null });

function problem(store: Store, rule: MailRule): string | null {
  if (!store.accounts.some(({ id }) => id === rule.account_id)) return 'The mailbox of this rule is no longer connected. Choose another one.';
  if (!rule.conditions.length) return 'Add at least one condition';
  if (rule.conditions.some((one) => 'value' in one && !one.value.trim())) return 'Complete every condition';
  if (rule.conditions.some((one) => (one.kind === 'from' || one.kind === 'to') && !/^\S+@\S+$/.test(one.value)))
    return 'Write the whole address, such as name@example.com';
  return rule.action.kind === 'label' && !rule.action.label ? 'Choose a label' : null;
}
function matches(rule: MailRule, email: Sample): boolean {
  const holds = (one: MailRule['conditions'][number]) => {
    if (one.kind === 'from') return same(email.from_addr, one.value);
    if (one.kind === 'to') return [...email.to, ...email.cc].some((address) => same(address.replace(/^.*<|>$/g, ''), one.value));
    if (one.kind === 'subject') return within(email.subject, one.value);
    if (one.kind === 'attachment') return email.attachments.length > 0;
    return email.attachments.some(({ name }) => within(name, one.value));
  };
  return email.account_id === rule.account_id && (rule.all ? rule.conditions.every(holds) : rule.conditions.some(holds));
}
const done = (rule: MailRule, email: Sample) =>
  rule.action.kind === 'label' ? email.labels.includes(rule.action.label) : rule.action.kind === 'seen' ? email.read : email.folder !== 'Inbox';
function change(rule: MailRule, email: Sample, on: boolean) {
  const { action } = rule;
  if (action.kind === 'label') email.labels = on ? [...email.labels, action.label] : email.labels.filter((label) => label !== action.label);
  else if (action.kind === 'seen') email.read = on;
  else email.folder = on ? 'Archive' : 'Inbox';
}
function evaluate(store: Store, rule: MailRule) {
  const at = rules.findIndex(({ id }) => id === rule.id);
  const above = (at < 0 ? rules : rules.slice(0, at)).filter(({ enabled }) => enabled);
  return store.emails.filter((email) => matches(rule, email)).sort((a, b) => b.date - a.date).map((email) => {
    const by = above.find((other) => matches(other, email))?.id ?? null;
    const excluded = ['Trash', 'Spam', 'Sent', 'Drafts'].includes(email.folder);
    const effect: RuleEffect = excluded ? 'excluded' : by !== null ? 'preempted' : done(rule, email) ? 'already' : 'change';
    return { id: email.id, effect, by: excluded ? null : by };
  });
}
const refuse = (text: string, code = 'validation') => { throw { message: text, code }; };
const stale = 'The messages or the rules changed after this preview. Look at the new one and confirm again.';

/** Answers `handled: false` for the commands that are not about the rules. `changed` tells the list which messages moved. */
export function previewRules(command: string, args: Record<string, unknown>, store: Store, changed: (accountId: number, ids: number[]) => void):
  { handled: true; value: unknown } | { handled: false } {
  const answer = (value?: unknown) => ({ handled: true as const, value: structuredClone(value) });
  const kept = () => {
    const rule = rules.find(({ id }) => id === args.id) ?? refuse('Rule not found', 'not_found');
    if (args.revision !== undefined && args.revision !== rule.revision) refuse('The rules changed. Reopen them before changing them.', 'revision_conflict');
    return rule;
  };
  switch (command) {
    case 'list_rules':
      return answer(rules.map(({ run, ...rule }): RuleEntry => ({ ...rule, problem: problem(store, rule), arrivals: empty(0), run })));
    case 'save_rule': {
      const rule = structuredClone(args.rule) as MailRule;
      const wrong = problem(store, rule);
      if (wrong) refuse(wrong);
      if (!rule.id) rules.push({ ...rule, id: ++nextId, revision: 1, run: null });
      else {
        const at = rules.findIndex(({ id, revision }) => id === rule.id && revision === rule.revision);
        if (at < 0) refuse('The rules changed. Reopen them before changing them.', 'revision_conflict');
        rules[at] = { ...rules[at], ...rule, revision: rule.revision + 1 };
      }
      changed(rule.account_id, []);
      const { run: _, ...saved } = rules.find(({ id }) => id === (rule.id || nextId))!;
      return answer(saved);
    }
    case 'enable_rule': {
      const rule = kept();
      rule.enabled = args.enabled === true;
      rule.revision++;
      return answer();
    }
    case 'delete_rule': {
      const { id } = kept();
      rules = rules.filter((rule) => rule.id !== id);
      return answer();
    }
    case 'order_rules': {
      const ids = args.ids as number[];
      rules.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      return answer();
    }
    case 'preview_rule': {
      const rule = structuredClone(args.rule) as MailRule;
      const wrong = problem(store, rule);
      if (wrong) refuse(wrong);
      seen = { rule, found: evaluate(store, rule) };
      const count = (effect: RuleEffect) => seen!.found.filter((one) => one.effect === effect).length;
      const counts: RulePreview = { token: ++token, change: count('change'), already: count('already'), excluded: count('excluded'), unknown: 0, preempted: count('preempted') };
      return answer(counts);
    }
    case 'preview_rule_rows': {
      if (args.token !== token || !seen) refuse(stale, 'rule_preview_changed');
      const from = Number(args.offset);
      return answer(seen!.found.filter(({ effect }) => effect === args.effect).slice(from, from + 50).map(({ id, by }) => {
        const email = store.emails.find((one) => one.id === id)!;
        return { id, by, from: email.from_name || email.from_addr, subject: email.subject, date: email.date, folder: email.folder };
      }));
    }
    case 'apply_rule': {
      const rule = rules.find(({ id }) => id === seen?.rule.id);
      if (args.token !== token || !seen || !rule || JSON.stringify(evaluate(store, rule)) !== JSON.stringify(seen.found)) refuse(stale, 'rule_preview_changed');
      const ids = seen!.found.filter(({ effect }) => effect === 'change').map(({ id }) => id);
      for (const email of store.emails) if (ids.includes(email.id)) change(rule!, email, true);
      rule!.run = { ...empty(token), total: ids.length, done: ids.length, ids };
      seen = null;
      changed(rule!.account_id, ids);
      return answer(ids.length);
    }
    case 'undo_rule': {
      const rule = kept();
      if (!rule.run) return answer(0);
      const { ids } = rule.run;
      for (const email of store.emails) if (ids.includes(email.id)) change(rule, email, false);
      rule.run = { ...empty(rule.run.run), total: ids.length, undone: ids.length, ids: [] };
      changed(rule.account_id, ids);
      return answer(ids.length);
    }
    case 'retry_rule':
    case 'stop_rule':
      return answer();
    default:
      return { handled: false };
  }
}
