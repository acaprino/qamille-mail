import type { Account } from './types';

/** Mirror of `MailSyncStatus` in app/src/application/mail_sync_status.rs: the retained last result per account. */
export interface MailSyncStatus {
  revision: number;
  accounts: { account_id: number; phase: 'syncing' | 'complete' | 'error'; added: number; errors: string[]; needs_reconnect: boolean }[];
}

/**
 * The sync errors worth an alert: the retained errors of the connected accounts plus the
 * failure of the last manual request, each once. The sync phase itself is not read from the
 * status: it reaches the user only through the activity indicator (ADR-0007 decision 7,
 * INV-009), fed by the typed `sync-progress` events.
 */
export function syncErrors(accounts: Account[], status: MailSyncStatus, requestError = ''): string[] {
  const connected = accounts.filter((account) => account.kind === 'Gmail');
  const states = status.accounts.filter((state) => connected.some((account) => account.id === state.account_id));
  return [...new Set([...states.flatMap((state) => state.errors), ...(requestError ? [requestError] : [])])];
}

/** The floating alert needs the next action. The button and the status retain the full server reply. `say` translates an error. */
export function syncAlert(accounts: Account[], status: MailSyncStatus, errors: string[], reconnect: string, say = (error: string) => error): string {
  if (!errors.length) return '';
  const hints = new Map<string, string>();
  for (const state of status.accounts) {
    if (!state.needs_reconnect) continue;
    const account = accounts.find((item) => item.id === state.account_id && item.kind === 'Gmail');
    if (account) for (const error of state.errors) hints.set(error, `${account.email}: ${reconnect}`);
  }
  return [...new Set(errors.map((error) => hints.get(error) ?? say(error)))].join('\n');
}

/** The lines of an alert, with what several mailboxes have in common said once, after their addresses. */
export function saidOnce(alert: string): string {
  const said = new Map<string, string[]>();
  for (const line of alert.split('\n')) {
    const [, mailbox, trouble = line] = /^([^\s:@]+@[^\s:@]+): (.+)$/.exec(line) ?? [];
    said.set(trouble, [...(said.get(trouble) ?? []), ...(mailbox ? [mailbox] : [])]);
  }
  return [...said].map(([trouble, mailboxes]) => (mailboxes.length ? `${mailboxes.join(', ')}: ${trouble}` : trouble)).join('\n');
}

/**
 * How many messages «In elenco» counts against: the list also holds Spam, Trash and what arrived
 * after the walk of All Mail, so its own count is the least there is, and all there is once the walk ended.
 */
export function listedTotal(listed: number, history: { total: number; complete: boolean }): number {
  return history.complete ? listed : Math.max(history.total, listed);
}
