import { useRef } from 'react';
import { useDirtyCloseGuard } from '../lib/use-dirty-close-guard';
import { call, errorText } from '../lib/api';
import { accountHex } from '../lib/account-color';
import { tr } from '../lib/i18n';
import { isPec } from '../lib/pec';
import { releasePictures } from '../lib/remote-images';
import { useReactive } from '../lib/store';
import type { Account, SenderAlias, SenderSettings, Signature, SignatureBinding, Workspace } from '../lib/types';
import { chosenName } from '../lib/user-name';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import Dialog from '../ui/Dialog';
import { FieldGroup, FieldRow, FormField } from '../ui/Field';
import Icon from '../ui/Icon';
import { Input } from '../ui/Input';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Cluster, Column, Heading, Text, ToggleGroup, ToggleGroupItem } from '../ui/Layout';
import Note from '../ui/Note';
import { isEmailAddress, RichTextEditor, sanitizeEditorHtml, type RichTextEditorViewMode } from '../ui/RichText';
import Select from '../ui/Select';
import SignaturePosition, { positionLabel } from './SignaturePosition';

type Props = {
  workspace: Workspace;
  changed: () => void;
  notify: (message: string, error?: boolean) => void;
};
type Edit =
  | { kind: 'signature'; signature: Signature }
  | { kind: 'sender'; accountId: number; primary: boolean; original: string; email: string; name: string;
      signature: SignatureBinding; afterQuote: boolean };
type Removal = { kind: 'signature'; id: number; name: string } | { kind: 'alias'; accountId: number; email: string };

const noSignature = () => tr('Nessuna firma', 'No signature');
const automatic = () => tr('Ultima usata', 'Last used');
const signatureValue = (binding: SignatureBinding) => typeof binding === 'object' ? String(binding.Id) : binding;
const aliasBinding = (alias: SenderAlias): SignatureBinding => alias.signature_id ? { Id: alias.signature_id } : 'None';

function senderPreferences(account: Account, aliases = account.aliases ?? []): SenderSettings {
  return { signature: account.signature, signature_after_quote: !!account.signature_after_quote, aliases };
}

function senderChanges(account: Account, edit: Extract<Edit, { kind: 'sender' }>): SenderSettings {
  if (edit.primary) {
    return { ...senderPreferences(account), signature: edit.signature, signature_after_quote: edit.afterQuote };
  }
  const email = edit.email.trim();
  if (!isEmailAddress(email)) throw new Error('Check the sender address and name');
  const aliases = account.aliases ?? [];
  if (account.email.toLowerCase() === email.toLowerCase() ||
      aliases.some((a) => a.email !== edit.original && a.email.toLowerCase() === email.toLowerCase())) {
    throw new Error('This sender address is already listed');
  }
  const alias: SenderAlias = {
    name: edit.name.trim(), email, signature_after_quote: edit.afterQuote,
    signature_id: typeof edit.signature === 'object' ? edit.signature.Id : null,
  };
  return senderPreferences(account, edit.original
    ? aliases.map((a) => a.email === edit.original ? alias : a)
    : [...aliases, alias]);
}

export default function SignatureSettings({ workspace, changed, notify }: Props) {
  const { accounts, signatures } = workspace;
  const opener = useRef<HTMLElement | null>(null);
  const state = useReactive(() => ({
    accountId: accounts[0]?.id,
    edit: null as Edit | null,
    initial: '',
    mode: 'visual' as RichTextEditorViewMode,
    removal: null as Removal | null,
    discard: false,
    busy: false,
    importing: [] as number[],
    error: '',
  }));
  const account = accounts.find((item) => item.id === state.accountId) ?? accounts[0];
  const { edit, removal, busy } = state;
  useDirtyCloseGuard(
    'signature-editor',
    !!edit && (busy || JSON.stringify(edit) !== state.initial),
    () => notify(tr('Salva o scarta le modifiche a firme e mittenti prima di uscire.', 'Save or discard your signature and sender changes before quitting.'), true),
    async () => false,
  );
  const addAlias = tr('Aggiungi alias', 'Add alias');
  const newSignature = tr('Nuova firma', 'New signature');
  const editSender = tr('Modifica mittente', 'Edit sender');
  const signatureLabel = (binding: SignatureBinding, afterQuote: boolean) => {
    const name = binding === 'MostRecent' ? automatic()
      : binding === 'None' ? null : signatures.find((s) => s.id === binding.Id)?.name;
    return name ? `${name} · ${positionLabel(afterQuote)}` : noSignature();
  };

  function begin(next: Edit) {
    state.edit = next;
    state.mode = 'visual';
    state.initial = JSON.stringify(next);
    state.error = '';
  }
  function close() {
    if (state.busy) return;
    if (JSON.stringify(state.edit) !== state.initial) state.discard = true;
    else state.edit = null;
  }
  async function openSignature(signature?: Signature) {
    if (state.busy) return;
    opener.current = document.activeElement as HTMLElement;
    state.busy = true;
    try {
      const body = !signature || signature.html ? signature?.body ?? ''
        : await call<string>('render_body', { body: signature.body, format: 'Rich' });
      begin({ kind: 'signature', signature: {
        id: signature?.id ?? 0, name: signature?.name ?? '', body, modified: signature?.modified ?? 0, html: true,
      } });
    } catch (error) {
      notify(errorText(error), true);
    } finally {
      state.busy = false;
    }
  }
  function openSender(sender: 'primary' | 'new' | SenderAlias) {
    if (state.busy || !account) return;
    opener.current = document.activeElement as HTMLElement;
    const alias = typeof sender === 'string' ? null : sender;
    const primary = sender === 'primary';
    begin({
      kind: 'sender', accountId: account.id, primary, original: alias?.email ?? '',
      email: primary ? account.email : alias?.email ?? '', name: alias?.name ?? '',
      signature: primary ? account.signature : alias ? aliasBinding(alias) : 'None',
      afterQuote: primary ? !!account.signature_after_quote : !!alias?.signature_after_quote,
    });
  }
  async function write(action: () => Promise<string>) {
    if (state.busy) return;
    state.busy = true;
    state.error = '';
    try {
      const message = await action();
      state.edit = null;
      state.removal = null;
      changed();
      notify(message);
    } catch (error) {
      if (state.edit || state.removal) state.error = errorText(error);
      else notify(errorText(error), true);
    } finally {
      state.busy = false;
    }
  }
  async function saveSenders(settings: SenderSettings) {
    // The settings snapshot may contain reactive proxies, which the bridge cannot clone.
    const request = { accountId: account.id, expected: senderPreferences(account), settings };
    try {
      await call('save_sender_settings', JSON.parse(JSON.stringify(request)));
    } catch (error) {
      changed();
      throw error;
    }
  }
  async function save() {
    if (!edit) return;
    await write(async () => {
      if (edit.kind === 'signature') {
        // Text copied from a draft has a grey box in the place of each picture not loaded yet.
        const signature = { ...edit.signature, body: sanitizeEditorHtml(releasePictures(edit.signature.body)) };
        if (!signature.body.trim()) throw new Error('Enter a signature');
        await call('save_signature', { signature });
        return tr('Firma salvata', 'Signature saved');
      }
      if (!account || account.id !== edit.accountId) throw new Error('Account not found');
      await saveSenders(senderChanges(account, edit));
      return tr('Mittente salvato', 'Sender saved');
    });
  }
  async function remove() {
    if (!removal) return;
    await write(async () => {
      if (removal.kind === 'signature') {
        await call('delete_signature', { id: removal.id });
        return tr('Firma eliminata', 'Signature deleted');
      }
      if (!account || account.id !== removal.accountId) throw new Error('Account not found');
      await saveSenders(senderPreferences(account, account.aliases?.filter((a) => a.email !== removal.email)));
      return tr('Alias rimosso da Qamille', 'Alias removed from Qamille');
    });
  }
  async function importAliases() {
    const { id, email } = account;
    if (state.importing.includes(id)) return;
    state.importing.push(id);
    try {
      const count = await call<number>('import_sender_aliases', { accountId: id });
      if (count) changed();
      notify(count
        ? tr(`Alias importati per ${email} (${count})`, `Aliases imported for ${email} (${count})`)
        : tr(`Nessun nuovo alias verificato per ${email}`, `No new verified aliases for ${email}`));
    } catch (error) {
      notify(errorText(error), true);
    } finally {
      state.importing = state.importing.filter((item) => item !== id);
    }
  }

  const errorNote = state.error ? <Note tone="error" title={state.error} /> : null;
  return (
    <>
      <Heading level={2}>{tr('Firme e alias', 'Signatures and aliases')}</Heading>
      <Column gap="xl">
        <Column gap="sm">
          <Cluster justify="between">
            <Heading level={3}>{tr('Firme', 'Signatures')}</Heading>
            <Button variant="primary" disabled={busy} onClick={() => void openSignature()}>
              <Icon name="plus" size={16} />{newSignature}
            </Button>
          </Cluster>
          {signatures.length ? (
            <ItemList aria-label={tr('Firme', 'Signatures')}>
              {signatures.map((signature) => (
                <ItemRow key={signature.id} title={signature.name} leading={<Icon name="edit" size={16} />}
                  onClick={() => void openSignature(signature)}
                  actions={
                    <Button variant="icon" aria-label={tr(`Elimina firma ${signature.name}`, `Delete signature ${signature.name}`)}
                      disabled={busy} onClick={() => {
                        state.error = '';
                        state.removal = { kind: 'signature', id: signature.id, name: signature.name };
                      }}>
                      <Icon name="trash" size={16} />
                    </Button>
                  }
                />
              ))}
            </ItemList>
          ) : <Text variant="muted">{tr('Crea una firma e assegnala a un indirizzo.', 'Create a signature and assign it to an address.')}</Text>}
        </Column>
        <Column gap="md">
          <Heading level={3}>{tr('Firma per indirizzo', 'Signature by address')}</Heading>
          {account ? (
            <>
              <FieldGroup variant="quiet" aria-label={tr('Casella di posta', 'Mailbox')}>
                <FieldRow label={tr('Account', 'Account')} layout="fill">
                  <Select value={String(account.id)} disabled={busy}
                    items={accounts.map((a) => ({ value: String(a.id), label: a.email,
                      mark: <Avatar name={a.name || a.email} color={accountHex(a.color)} size="xs" decorative /> }))}
                    onChange={(value) => (state.accountId = Number(value))} />
                </FieldRow>
              </FieldGroup>
              <Text variant="muted">{tr('Seleziona un indirizzo per scegliere la firma e dove inserirla.',
                'Select an address to choose its signature and position.')}</Text>
              <ItemList aria-label={tr('Mittenti', 'Senders')}>
                <ItemRow title={account.email} description={signatureLabel(account.signature, !!account.signature_after_quote)}
                  leading={<Avatar name={account.name || account.email} color={accountHex(account.color)} size="sm" decorative />}
                  meta={tr('Principale', 'Primary')} onClick={() => openSender('primary')} />
                {account.aliases?.map((alias) => (
                  <ItemRow key={alias.email} title={alias.email} description={signatureLabel(aliasBinding(alias), alias.signature_after_quote)}
                    leading={<Avatar name={alias.name || alias.email} size="sm" decorative />}
                    meta="Alias" onClick={() => openSender(alias)}
                    actions={
                      <Button variant="icon" aria-label={tr(`Rimuovi alias ${alias.email}`, `Remove alias ${alias.email}`)}
                        disabled={busy} onClick={() => {
                          state.error = '';
                          state.removal = { kind: 'alias', accountId: account.id, email: alias.email };
                        }}>
                        <Icon name="trash" size={16} />
                      </Button>
                    }
                  />
                ))}
              </ItemList>
              <Cluster>
                {/* A certified mailbox sends only from its own address. */}
                {!isPec(account) && (
                  <Button variant="secondary" disabled={busy} onClick={() => openSender('new')}>
                    <Icon name="plus" size={16} />{addAlias}
                  </Button>
                )}
                {account.kind === 'Gmail' && account.oauth_client_id && (
                  <Button variant="secondary" disabled={state.importing.includes(account.id)} onClick={() => void importAliases()}>
                    {state.importing.includes(account.id) ? tr('Importazione in corso…', 'Importing…')
                      : tr('Importa alias da Gmail', 'Import Gmail aliases')}
                  </Button>
                )}
              </Cluster>
            </>
          ) : <Text variant="muted">{tr('Collega un account per assegnare le firme.', 'Connect an account to assign signatures.')}</Text>}
        </Column>
      </Column>
      {edit && (
        <Dialog open width={edit.kind === 'signature' ? 'xl' : 'md'} restoreFocusTo={opener}
          onOpenChange={(open) => { if (!open) close(); }}
          title={edit.kind === 'signature' ? edit.signature.id ? tr('Modifica firma', 'Edit signature') : newSignature
            : edit.primary || edit.original ? editSender : addAlias}
          description={edit.kind === 'sender' ? edit.primary ? edit.email : tr(`Invia tramite ${account?.email}`, `Send via ${account?.email}`) : undefined}
          footer={<>
            <Button variant="text" disabled={busy} onClick={close}>{tr('Annulla', 'Cancel')}</Button>
            <Button variant="primary" loading={busy}
              loadingText={edit.kind === 'sender' && !edit.primary && !edit.original && account?.oauth_client_id
                ? tr('Controllo in Gmail…', 'Checking with Gmail…') : tr('Salvataggio…', 'Saving…')}
              disabled={edit.kind === 'signature'
                ? !edit.signature.name.trim() || !edit.signature.body.trim() : !edit.email.trim()} onClick={() => void save()}>
              {edit.kind === 'signature' ? tr('Salva firma', 'Save signature') : tr('Salva mittente', 'Save sender')}
            </Button>
          </>}>
          <Column gap="md">
            {errorNote}
            {edit.kind === 'signature' ? (
              <>
                <FormField label={tr('Nome della firma', 'Signature name')} required>
                  <Input value={edit.signature.name} disabled={busy} onChange={(e) => (edit.signature.name = e.currentTarget.value)} />
                </FormField>
                <ToggleGroup aria-label={tr('Vista della firma', 'Signature view')} value={state.mode}
                  onValueChange={(v) => { if (v === 'visual' || v === 'source' || v === 'split') state.mode = v; }}>
                  <ToggleGroupItem value="visual">{tr('Grafica', 'Visual')}</ToggleGroupItem>
                  <ToggleGroupItem value="source">HTML</ToggleGroupItem>
                  <ToggleGroupItem value="split">{tr('Affiancata', 'Split')}</ToggleGroupItem>
                </ToggleGroup>
                <RichTextEditor aria-label={tr('Testo della firma', 'Signature text')} editMode="html"
                  value={edit.signature.body} disabled={busy} sanitized viewMode={state.mode}
                  onViewModeChange={(mode) => (state.mode = mode)}
                  toolbarViewMode="multiRow" toolbarItems={['bold', 'italic', 'underline', '|', 'fontName', 'fontSize',
                    'fontColor', 'alignment', '|', 'hyperlink', 'image', 'table', '|', 'clearFormat', 'pasteFormat', 'undo', 'redo']}
                  onChange={(html) => (edit.signature.body = html)} />
                {edit.signature.body.length > 5_000 && new TextEncoder().encode(edit.signature.body).length > 20_000 && (
                  <Text variant="muted">{tr('Oltre 20.000 byte la firma viene salvata solo su questo dispositivo.',
                    'Signatures over 20,000 bytes are saved only on this device.')}</Text>
                )}
              </>
            ) : (
              <FieldGroup variant="quiet" aria-label={editSender}>
                {!edit.primary && <>
                  <FieldRow label={tr('Indirizzo alias', 'Alias address')} layout="stack" required
                    help={account?.oauth_client_id
                      ? tr('Usa un indirizzo già autorizzato in “Invia messaggio come” di Gmail.',
                        'Use an address already authorized under “Send mail as” in Gmail.')
                      : tr('Usa un indirizzo già autorizzato in “Invia messaggio come” di Gmail. Con una password per le app Qamille non può controllarlo: se non lo è, chi riceve vede il tuo indirizzo principale.',
                        'Use an address already authorized under “Send mail as” in Gmail. With an app password Qamille cannot check it: if it is not, recipients see your main address.')}>
                    <Input type="email" disabled={busy} value={edit.email} onChange={(e) => (edit.email = e.currentTarget.value)} />
                  </FieldRow>
                  <FieldRow label={tr('Nome mittente', 'Sender name')} layout="stack">
                    <Input disabled={busy} value={edit.name} placeholder={chosenName(workspace.settings.user_name)}
                      onChange={(e) => (edit.name = e.currentTarget.value)} />
                  </FieldRow>
                </>}
                <FieldRow label={tr('Firma predefinita', 'Default signature')} layout="stack">
                  <Select disabled={busy} value={signatureValue(edit.signature)}
                    items={[{ value: 'None', label: noSignature() },
                      ...(edit.primary ? [{ value: 'MostRecent', label: automatic() }] : []),
                      ...signatures.map((sig) => ({ value: String(sig.id), label: sig.name }))]}
                    onChange={(v) => { edit.signature = v === 'None' || v === 'MostRecent' ? v : { Id: Number(v) }; }} />
                </FieldRow>
                <SignaturePosition afterQuote={edit.afterQuote} disabled={busy} onChange={(value) => (edit.afterQuote = value)} />
              </FieldGroup>
            )}
          </Column>
        </Dialog>
      )}
      <ConfirmDialog open={state.discard} onOpenChange={(open) => (state.discard = open)}
        title={tr('Scartare le modifiche?', 'Discard changes?')}
        confirmLabel={tr('Scarta', 'Discard')} cancelLabel={tr('Continua a modificare', 'Keep editing')}
        onConfirm={() => { state.edit = null; state.discard = false; }} />
      {removal && (
        <ConfirmDialog open busy={busy} onOpenChange={(open) => { if (!open && !busy) state.removal = null; }}
          title={removal.kind === 'signature'
            ? tr(`Eliminare “${removal.name}”?`, `Delete “${removal.name}”?`)
            : tr(`Rimuovere ${removal.email}?`, `Remove ${removal.email}?`)}
          description={removal.kind === 'signature'
            ? tr('La firma verrà rimossa dagli indirizzi e dalle bozze che la usano.',
              'The signature will be removed from addresses and drafts that use it.')
            : tr('L’alias resta disponibile in Gmail.', 'The alias remains available in Gmail.')}
          confirmLabel={removal.kind === 'signature' ? tr('Elimina firma', 'Delete signature') : tr('Rimuovi alias', 'Remove alias')}
          onConfirm={() => void remove()}>{errorNote}</ConfirmDialog>
      )}
    </>
  );
}
