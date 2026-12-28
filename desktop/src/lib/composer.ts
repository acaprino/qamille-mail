import type { Account, Draft, Signature } from './types';

export interface ComposerState {
  subject: string;
  recipient: string;
  status: 'unsaved' | 'saving' | 'saved' | 'failed';
  dirty: boolean;
  busy: boolean;
  /** A question before the send waits for the person. */
  asking: boolean;
}

export interface ComposerHandle {
  flush: () => Promise<boolean>;
  close: () => Promise<void>;
  isBusy: () => boolean;
}

/** Nobody wrote in it: the signature it starts with does not count. */
export function isBlankDraft(draft: Draft): boolean {
  return !draft.attachments.length
    && ![draft.to, draft.cc, draft.bcc, draft.subject, draft.body, draft.quote].some((text) => text?.trim());
}

export function senderKey(accountId: number, alias?: string | null): string {
  return alias ? `${accountId}:${alias.toLowerCase()}` : String(accountId);
}

type SenderChoice = {
  value: string;
  label: string;
  name: string;
  color: number[];
  via?: string;
  defaults: Pick<Draft, 'account_id' | 'from_alias' | 'signature_id' | 'signature_after_quote'>;
};

/** Match Store::signature_for_new when switching From without another IPC round trip. */
export function senderChoices(accounts: Account[], signatures: Signature[], lockedAccountId?: number): SenderChoice[] {
  const valid = new Set(signatures.map((s) => s.id));
  const newest = signatures.reduce<Signature | undefined>((best, next) =>
    !best || best.modified <= next.modified ? next : best, undefined);
  return accounts.flatMap((account) => {
    if (lockedAccountId !== undefined && account.id !== lockedAccountId) return [];
    const binding = account.signature;
    const primary = binding === 'None' ? null : typeof binding === 'object' ? binding.Id
      // 0: the last message left without a signature.
      : account.last_signature === 0 ? null
      : account.last_signature && valid.has(account.last_signature) ? account.last_signature : newest?.id;
    return [null, ...(account.aliases ?? [])].map((alias) => {
      const signature = alias ? alias.signature_id : primary;
      const name = alias ? alias.name : account.name;
      const email = alias?.email ?? account.email;
      return {
        value: senderKey(account.id, alias?.email),
        name: name || email,
        color: account.color,
        via: alias ? account.email : undefined,
        label: name && name !== email ? `${name} <${email}>` : email,
        defaults: {
          account_id: account.id,
          from_alias: alias?.email ?? null,
          signature_id: signature && valid.has(signature) ? signature : null,
          signature_after_quote: alias?.signature_after_quote ?? account.signature_after_quote ?? false,
        },
      };
    });
  });
}

// Copy message content into a fresh identity without copying provider/sync metadata.
export function copiedDraft(source: Draft, created: Pick<Draft, 'id' | 'updated'>): Draft {
  return {
    ...created,
    account_id: source.account_id,
    from_alias: source.from_alias ?? null,
    signature_after_quote: source.signature_after_quote ?? false,
    to: source.to,
    cc: source.cc,
    bcc: source.bcc,
    subject: source.subject,
    body: source.body,
    reply_to: source.reply_to,
    attachments: [...source.attachments],
    format: source.format,
    signature_id: source.signature_id,
    quote: source.quote,
    send_at: null,
  };
}

