import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import Button from '../ui/Button';
import { Disclosure, FieldGroup, FieldRow, FormField } from '../ui/Field';
import { Cluster, Column, Heading, Page, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Select, { SearchableSelect } from '../ui/Select';
import Switch from '../ui/Switch';
import { call, desktop, errorText } from '../lib/api';
import { aiKeyUpdate, assistantEndpoint, providerItems as serverProviderItems, reconsentText, type LlmStatus } from '../lib/assistant-server';
import type { Appearance } from '../lib/appearance';
import type { Look } from '../theme/look';
import LookSettings from '../ui/LookSettings';
import { cancelGoogle, connectGoogle, signInStopped } from '../lib/google-sign-in';
import { languageChoice, setLanguageChoice, tr, type LanguageChoice } from '../lib/i18n';
import type { MailSyncStatus } from '../lib/mail-sync';
import { timeZoneChoices } from '../lib/regional';
import type { SectionDraft } from '../lib/section-draft';
import { useViewSidebar } from '../lib/view-sidebar';
import { useReactive } from '../lib/store';
import { tick } from '../lib/tick';
import type { MailboxConnection, Settings as WorkspaceSettings, Workspace } from '../lib/types';
import { chosenName, UNNAMED } from '../lib/user-name';
import AccountStorage from './AccountStorage';
import AccountsSettings from './AccountsSettings';
import GoogleSetupGuide from './GoogleSetupGuide';
import GoogleSignInDialog from './GoogleSignInDialog';
import IndexingSettings from './IndexingSettings';
import McpSettings from './McpSettings';
import MeetingSettings from './MeetingSettings';
import ContactsSettings from './contacts/ContactsSettings';
import ComputeSettings, { computeTitle } from './ComputeSettings';
import DesktopSettings from './DesktopSettings';
import VaultSettings from './VaultSettings';
import { Input } from '../ui/Input';
import RuleSettings from './RuleSettings';
import SignatureSettings from './SignatureSettings';
import SummarySettings from './SummarySettings';
import UnsavedDialog from './UnsavedDialog';

export type SettingsHandle = {
  /** Opens a section by its key ('General', 'Accounts', 'Local storage', 'Search', 'Meetings'…); unknown keys are ignored. */
  showSection: (name: string) => void;
  /** Drops the unsaved edits, of the form and of the open section. */
  discard: () => void;
  /** Saves them; resolves to whether they were saved. */
  save: () => Promise<boolean>;
};

export type SettingsProps = {
  /** The Professional build carries its own server and Google client: nothing about them is set up here. */
  professional: boolean;
  sessionChanged: () => void;
  openDrafts: () => void;
  workspace: Workspace;
  syncStatus: MailSyncStatus;
  changed: (connection?: MailboxConnection) => void;
  notify: (message: string, error?: boolean) => void;
  appearance: Appearance;
  appearanceChanged: (value: Appearance) => void;
  singleKeyShortcuts?: boolean;
  singleKeyShortcutsChanged?: (enabled: boolean) => void;
  /** The scheme on the page now, and the person's look: every choice of the «Look» section applies at once. */
  scheme: 'light' | 'dark';
  look: Look;
  lookChanged: (look: Look) => void;
  /** Whether the form or the open section holds unsaved edits: the component reports it through `onDirtyChange`. */
  dirty?: boolean;
  /** Moves when a rule changed, or what became of the messages it acts on. */
  rulesVersion: number;
  onDirtyChange?: (value: boolean) => void;
  ref?: Ref<SettingsHandle>;
};

/** A plain deep copy, also of the reactive proxies (structuredClone cannot copy a Proxy). */
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const SECTION_NAMES: Record<string, [string, string]> = {
  General: ['Generali', 'General'],
  Look: ['Colori e densità', 'Colours and density'],
  Accounts: ['Account', 'Accounts'],
  'Local storage': ['Archivio locale', 'Local storage'],
  Assistant: ['Assistente', 'Assistant'],
  Signatures: ['Firme e alias', 'Signatures and aliases'],
  Search: ['Ricerca', 'Search'],
  Rules: ['Regole', 'Rules'],
  Compute: ['Calcolo', 'Compute'],
  Contacts: ['Rubrica', 'Contacts'],
  Meetings: ['Riunioni', 'Meetings'],
  'Agent access': ['Accesso agenti', 'Agent access'],
};
// The sections as the sidebar shows them while the settings are in sight: four groups, each row with its icon.
const SECTION_GROUPS: { id: string; label: [string, string]; sections: [string, string][] }[] = [
  { id: 'general', label: ['Generale', 'General'], sections: [['General', 'settings'], ['Look', 'sun']] },
  { id: 'mail', label: ['Posta', 'Mail'], sections: [['Accounts', 'mail'], ['Signatures', 'edit'], ['Local storage', 'archive'], ['Search', 'search'], ['Rules', 'filter']] },
  { id: 'ai', label: ['Intelligenza', 'Intelligence'], sections: [['Assistant', 'spark'], ['Compute', 'play'], ['Agent access', 'link']] },
  { id: 'modules', label: ['Moduli', 'Modules'], sections: [['Contacts', 'contacts'], ['Meetings', 'mic']] },
];
// Professional comes with its server set up: «Compute» is the person's Qamille account there, among the general sections.
const sectionGroups = (professional: boolean) =>
  professional
    ? SECTION_GROUPS.map((group) => ({
        ...group,
        sections: group.id === 'general' ? [...group.sections, ['Compute', 'account'] as [string, string]] : group.sections.filter(([name]) => name !== 'Compute'),
      }))
    : SECTION_GROUPS;
const sectionName = (key: string) => tr(SECTION_NAMES[key][0], SECTION_NAMES[key][1]);
// Select reads '' as "nothing chosen", so the automatic choice of the time zone and the regional format has a value of its own.
const AUTO = 'auto';

// The last wait for a Google sign-in: the one that reports its outcome, also once the settings are closed.
let googleWait: object | null = null;

function zoneOffset(zone: string): string {
  try {
    return (
      new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' })
        .formatToParts(new Date())
        .find((part) => part.type === 'timeZoneName')?.value || ''
    );
  } catch {
    return '';
  }
}

export default function Settings({
  sessionChanged,
  professional,
  openDrafts,
  workspace,
  syncStatus,
  changed,
  notify,
  appearance,
  appearanceChanged,
  singleKeyShortcuts = true,
  singleKeyShortcutsChanged,
  scheme,
  look,
  lookChanged,
  rulesVersion,
  onDirtyChange,
  ref,
}: SettingsProps) {
  // Read after an await and from the handle: always the current props.
  const props = useRef({ workspace, changed, notify, onDirtyChange });
  props.current = { workspace, changed, notify, onDirtyChange };
  const baseline = useRef<WorkspaceSettings>(copy(workspace.settings));
  const form = useReactive(() => ({
    settings: copy(workspace.settings),
    // «You» typed on the way to a longer name is not the placeholder.
    nameTyped: false,
    section: 'General',
    // The open section keeps unsaved edits of its own, and the section to open once they are settled.
    sectionDirty: false,
    nextSection: '',
    busy: false,
    aiKey: '',
    googleSecret: '',
    googlePending: false,
    googleDialog: false,
    googleError: '',
    googleHint: '',
    googleGuide: false,
    developerSettings: false,
  }));
  const { settings } = form;
  const keepKey = workspace.has_ai_key && aiKeyUpdate(workspace.settings, settings, '') === null;
  const googleCancelled = useRef(false);
  const disposed = useRef(false);
  const sectionDraft = useRef<SectionDraft | null>(null);
  const googleClientInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
    };
  }, []);

  // A change made elsewhere, such as the top bar's appearance toggle, reaches this form
  // unless the same field already has an unsaved edit here.
  const incomingKey = JSON.stringify(workspace.settings);
  useEffect(() => {
    const incoming = copy(props.current.workspace.settings);
    const target = form.settings as unknown as Record<string, unknown>;
    const before = baseline.current as unknown as Record<string, unknown>;
    const credentials = ['ai_provider', 'ai_base_url', 'google_client_id', 'settings_credential_receipt'];
    const credentialEdit = !!form.aiKey || !!form.googleSecret || credentials.some((key) => target[key] !== before[key]);
    const unmergedRotation = incoming.settings_credential_receipt !== form.settings.settings_credential_receipt && credentialEdit;
    // Keep the snapshot's key order even when connecting a mailbox adds the optional credential receipt.
    const merged = { ...incoming };
    const fields: Record<string, unknown> = merged;
    for (const key of new Set([...Object.keys(before), ...Object.keys(target)])) {
      if ((unmergedRotation && credentials.includes(key)) || JSON.stringify(target[key]) !== JSON.stringify(before[key])) {
        if (Object.hasOwn(target, key)) fields[key] = target[key];
        else delete fields[key];
      }
    }
    baseline.current = incoming;
    form.settings = merged;
  }, [incomingKey, form]);

  const formUnsaved = () =>
    JSON.stringify(form.settings) !== JSON.stringify(baseline.current) || !!form.aiKey || !!form.googleSecret;
  const unsaved = formUnsaved();
  const dirty = unsaved || form.sectionDirty;
  useEffect(() => {
    props.current.onDirtyChange?.(dirty);
  }, [dirty]);
  function reportDraft(draft: SectionDraft | null) {
    sectionDraft.current = draft;
    form.sectionDirty = !!draft;
  }

  const [zones] = useState(() => timeZoneChoices());
  // The assistant of the connected server: `unavailable` when not connected or without one.
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  useEffect(() => {
    let live = true;
    call<LlmStatus>('server_llm_status')
      .then((status) => live && setLlmStatus(status))
      .catch(() => live && setLlmStatus(null));
    return () => {
      live = false;
    };
  }, []);
  const zoneItems = [
    { value: AUTO, label: tr('Automatico · fuso del sistema', 'Automatic · system time zone') },
    ...zones.map((zone) => ({
      value: zone.value,
      label: `${zone.label} · ${zoneOffset(zone.value)}`,
    })),
  ];
  const languageItems = [
    {
      value: 'auto',
      label: tr(
        'Automatica · segue il formato regionale',
        'Automatic · follows the regional format',
      ),
    },
    { value: 'it', label: 'Italiano' },
    { value: 'en', label: 'English' },
  ];
  const localeItems = [
    {
      value: AUTO,
      label: tr('Automatico · formato del sistema', 'Automatic · system regional format'),
    },
    ...['it-IT', 'en-US', 'en-GB', 'fr-FR', 'de-DE', 'es-ES', 'pt-BR', 'ja-JP'].map((locale) => ({
      value: locale,
      label: locale,
    })),
  ];
  const undoItems = [5, 10, 15, 20, 30].map((seconds) => ({
    value: String(seconds),
    label: tr(`${seconds} secondi`, `${seconds} seconds`),
  }));
  const appearanceItems = [
    { value: 'system', label: tr('Automatico (come Windows)', 'Automatic (system)') },
    { value: 'light', label: tr('Chiaro', 'Light') },
    { value: 'dark', label: tr('Scuro', 'Dark') },
  ];
  // «Server Qamille» first when the connected server has an assistant; the providers with a key
  // of the person come after, under «Usa una tua chiave».
  const providerItems = serverProviderItems(llmStatus).map((item) => ({
    value: item.value,
    label:
      item.ownKey && llmStatus && llmStatus.kind !== 'unavailable'
        ? `${tr('Usa una tua chiave', 'Use your own key')} · ${tr(item.label.it, item.label.en)}`
        : tr(item.label.it, item.label.en),
  }));
  const reconsent = reconsentText(llmStatus);
  const accessItems = [
    { value: 'ReadOnly', label: tr('Solo lettura', 'Read only') },
    { value: 'Triage', label: tr('Lettura e organizzazione', 'Read and organize') },
    { value: 'Send', label: tr('Lettura, organizzazione e invio', 'Read, organize and send') },
  ];

  async function run(action: () => Promise<void | MailboxConnection>, message: string): Promise<boolean> {
    form.busy = true;
    try {
      const connection = await action();
      props.current.changed(connection ?? undefined);
      props.current.notify(message);
      return true;
    } catch (e) {
      props.current.notify(errorText(e), true);
      return false;
    } finally {
      form.busy = false;
    }
  }
  async function signInWithGoogle(loginHint = '') {
    form.googleDialog = true;
    if (form.googlePending) return;
    form.googlePending = true;
    form.googleHint = loginHint;
    form.googleError = '';
    googleCancelled.current = false;
    const wait = (googleWait = {});
    // Settings opened again join the same sign-in, and report it in place of the closed ones.
    const superseded = () => disposed.current && googleWait !== wait;
    try {
      const connection = await connectGoogle(loginHint);
      if (superseded()) return;
      form.googleDialog = false;
      props.current.changed(connection);
      props.current.notify(googleCancelled.current
        ? tr('Google aveva già confermato il collegamento. Puoi rimuovere la casella da Account.', 'Google had already confirmed the connection. You can remove the mailbox in Accounts.')
        : tr('Account Google collegato', 'Google account connected'));
    } catch (error) {
      if (superseded()) return;
      if (googleCancelled.current || signInStopped(error)) {
        form.googleDialog = false;
        return;
      }
      form.googleError = errorText(error);
      if (disposed.current || !form.googleDialog) props.current.notify(form.googleError, true);
    } finally {
      if (!disposed.current) form.googlePending = false;
    }
  }
  function cancelGoogleSignIn() {
    googleCancelled.current = true;
    cancelGoogle().catch((e) => {
      googleCancelled.current = false;
      props.current.notify(errorText(e), true);
    });
  }
  function showGoogleGuide() {
    form.googleDialog = false;
    form.googleGuide = true;
  }
  async function configureGoogle() {
    form.googleGuide = false;
    showSection('Accounts');
    form.developerSettings = true;
    await tick();
    googleClientInput.current?.focus();
  }
  function showSection(name: string) {
    if (!Object.hasOwn(SECTION_NAMES, name)) return;
    if (form.sectionDirty && name !== form.section) form.nextSection = name;
    else form.section = name;
  }
  async function leaveSection(save: boolean) {
    const next = form.nextSection;
    form.nextSection = '';
    if (save && sectionDraft.current && !(await sectionDraft.current.save())) return;
    form.section = next;
  }
  function discard() {
    sectionDraft.current?.discard();
    discardForm();
  }
  function discardForm() {
    form.settings = copy(props.current.workspace.settings);
    form.nameTyped = false;
    baseline.current = copy(props.current.workspace.settings);
    form.aiKey = '';
    form.googleSecret = '';
  }
  async function save(): Promise<boolean> {
    if (form.busy) return false;
    const sent = copy(form.settings);
    const aiKey = form.aiKey;
    const keyUpdate = aiKeyUpdate(baseline.current, sent, aiKey);
    const googleSecret = form.googleSecret;
    const saved = await run(
      async () => {
        const receipt = await call<string | null>('save_settings', {
          update: {
            settings: sent,
            ai_key: keyUpdate,
            google_client_secret: googleSecret || null,
          },
        });
        // A slow or failed workspace refresh must not expose the old chat to the new provider.
        if (keyUpdate !== null) sessionChanged();
        if (receipt) sent.settings_credential_receipt = form.settings.settings_credential_receipt = receipt;
        else {
          delete form.settings.settings_credential_receipt;
          delete sent.settings_credential_receipt;
        }
      },
      tr('Impostazioni salvate', 'Settings saved'),
    );
    if (saved) {
      if (form.aiKey === aiKey) form.aiKey = '';
      if (form.googleSecret === googleSecret) form.googleSecret = '';
      baseline.current = sent;
      // Leaving and reloading must wait for edits made during the write as well.
      return !form.aiKey && !form.googleSecret && JSON.stringify(form.settings) === JSON.stringify(sent);
    }
    return saved;
  }
  async function saveAll(): Promise<boolean> {
    // Both are tried: a section that refuses must not take the rest with it when Windows closes.
    const sectionSaved = !sectionDraft.current || (await sectionDraft.current.save());
    const formSaved = !formUnsaved() || (await save());
    return sectionSaved && formSaved;
  }
  useImperativeHandle(ref, () => ({ showSection, discard, save: saveAll }));

  const section = form.section;
  // The sections are the sidebar's rows while the settings are in sight (lib/view-sidebar.ts).
  useViewSidebar(
    sectionGroups(professional).map((group) => ({
      id: group.id,
      label: tr(group.label[0], group.label[1]),
      className: 'settings-nav',
      entries: group.sections.map(([name, icon]) => ({
        id: name,
        label: name === 'Compute' ? computeTitle(professional) : sectionName(name),
        icon,
        active: section === name,
        onSelect: () => showSection(name),
      })),
    })),
  );
  return (
    <>
      <section className="settings-page">
        {/* One screen: the title and «Save changes» stay in sight and the section's content scrolls under them in a
            short window. The key opens each section at its top, not at the place the previous one was scrolled to. */}
        <Page
          key={section}
          fit
          header={
            <Cluster justify="between" gap="md">
              <Heading level={1} size="page">{tr('Impostazioni', 'Settings')}</Heading>
              {section !== 'Local storage' && section !== 'Contacts' && section !== 'Look' && section !== 'Signatures' && (section !== 'Accounts' || unsaved) && (
                <div className="settings-actions">
                  {unsaved && (
                    <>
                      <span className="unsaved-note" role="status">
                        {tr('Modifiche non salvate', 'Unsaved changes')}
                      </span>
                      <Button variant="secondary" disabled={form.busy} onClick={discardForm}>
                        {tr('Annulla modifiche', 'Discard')}
                      </Button>
                    </>
                  )}
                  <Button
                    variant="primary"
                    disabled={form.busy || !unsaved}
                    onClick={() => void save()}
                  >
                    {form.busy ? tr('Attendi…', 'Working…') : tr('Salva modifiche', 'Save changes')}
                  </Button>
                </div>
              )}
            </Cluster>
          }
        >
          <div className="settings-content">
            {section === 'General' ? (
              <>
                <Heading level={2}>{sectionName('General')}</Heading>
                <Column gap="xl">
                  <FieldGroup label={tr('Identità e lingua', 'Identity and language')} variant="quiet">
                    <FieldRow
                      label={tr('Il tuo nome', 'Your name')}
                      help={tr('Compare nei messaggi in uscita.', 'Appears on outgoing messages.')}
                      layout="stack"
                    >
                      <Input
                        value={form.nameTyped ? settings.user_name : chosenName(settings.user_name)}
                        onChange={(e) => {
                          const name = e.currentTarget.value;
                          form.nameTyped = name !== '';
                          form.settings.user_name = name || (chosenName(baseline.current.user_name) ? '' : UNNAMED);
                        }}
                      />
                    </FieldRow>
                    <FieldRow
                      label={tr('Fuso orario', 'Time zone')}
                      help={tr('Date, ricerca e calendario usano questo fuso. La località viene cercata sul computer.', 'Dates, search and calendar use this time zone. City lookup stays on this computer.')}
                      layout="stack"
                    >
                      <SearchableSelect
                        value={settings.time_zone || AUTO}
                        options={zoneItems}
                        searchLabel={tr('Cerca una città o un fuso', 'Search for a city or time zone')}
                        onValueChange={(value) => (form.settings.time_zone = value === AUTO ? '' : value)}
                      />
                    </FieldRow>
                    <FieldRow
                      label={tr('Lingua', 'Language')}
                      help={tr('Si applica subito su questo computer.', 'Applies right away on this computer.')}
                    >
                      <Select
                        value={languageChoice()}
                        items={languageItems}
                        onChange={(value) => setLanguageChoice(value as LanguageChoice)}
                      />
                    </FieldRow>
                    <FieldRow label={tr('Formato regionale', 'Regional format')}>
                      <Select
                        value={settings.locale || AUTO}
                        items={localeItems}
                        onChange={(value) => (form.settings.locale = value === AUTO ? '' : value)}
                      />
                    </FieldRow>
                  </FieldGroup>
                  <FieldGroup label={tr('Posta e interfaccia', 'Mail and interface')} variant="quiet">
                    <FieldRow
                      label={tr('Tempo per annullare', 'Undo time')}
                      help={tr(
                        'Puoi annullare le azioni sulla posta, compreso l’invio, fino alla fine del conto alla rovescia. «Esci» interrompe il conto e prova subito a inviare i messaggi in attesa.',
                        'You can undo email actions, including Send, until the countdown ends. “Quit” ends the countdown and immediately tries to send pending messages.',
                      )}
                    >
                      <Select
                        value={String(settings.undo_seconds)}
                        items={undoItems}
                        onChange={(value) => (form.settings.undo_seconds = Number(value))}
                      />
                    </FieldRow>
                    <FieldRow
                      label={tr('Aspetto', 'Appearance')}
                      help={tr(
                        'Automatico segue il tema di sistema e aggiorna subito anche il contenuto delle email HTML.',
                        'Automatic follows the system theme and immediately updates HTML email content too.',
                      )}
                    >
                      <Select value={appearance} items={appearanceItems} onChange={(value) => appearanceChanged(value as Appearance)} />
                    </FieldRow>
                    {/* Kept with «Save changes», as the rest of the group: FieldRows (a SettingRow applies at once). */}
                    <FieldRow
                      label={tr('Organizza la posta in arrivo', 'Organize incoming mail')}
                      help={tr('Riconosce i messaggi urgenti, le notifiche e le newsletter.', 'Recognizes urgent messages, notifications and newsletters.')}
                    >
                      <Switch checked={settings.auto_classify} onChange={(on) => (form.settings.auto_classify = on)} />
                    </FieldRow>
                    <FieldRow
                      label={tr('Suggerisci etichette', 'Suggest labels')}
                      help={tr('Etichetta i messaggi in base al contenuto.', 'Label messages based on their content.')}
                    >
                      <Switch checked={settings.auto_tag} onChange={(on) => (form.settings.auto_tag = on)} />
                    </FieldRow>
                    {singleKeyShortcutsChanged && <FieldRow
                      label={tr('Scorciatoie a un tasto', 'Single-key shortcuts')}
                      help={tr('Attiva N, R ed E per scrivere, rispondere e archiviare. Si applica subito.', 'Enable N, R and E to compose, reply and archive. Applies immediately.')}
                    >
                      <Switch checked={singleKeyShortcuts} onChange={singleKeyShortcutsChanged} />
                    </FieldRow>}
                  </FieldGroup>
                  <FieldGroup label={tr('Lettura', 'Reading')} variant="quiet">
                    <FieldRow
                      label={tr('Blocca immagini remote', 'Block remote images')}
                      help={tr(
                        'Il mittente può usarle per sapere quando apri un messaggio. Con «Carica immagini» le vedi in quel messaggio, finché resta aperto.',
                        'The sender can use them to know when you open a message. “Load images” shows them in that message, while it stays open.',
                      )}
                    >
                      <Switch checked={settings.block_remote_images} onChange={(on) => (form.settings.block_remote_images = on)} />
                    </FieldRow>
                    <FieldRow
                      label={tr('Rimuovi parametri pubblicitari', 'Remove advertising parameters')}
                      help={tr(
                        'Quando apri o copi un link di un messaggio, toglie ciò che serve solo a misurare la pubblicità. I link di accesso, pagamento o disiscrizione restano interi.',
                        'When you open or copy a link of a message, leaves out what only measures advertising. Sign-in, payment and unsubscribe links stay whole.',
                      )}
                    >
                      <Switch checked={settings.strip_link_tracking} onChange={(on) => (form.settings.strip_link_tracking = on)} />
                    </FieldRow>
                  </FieldGroup>
                  {desktop && <DesktopSettings />}
                </Column>
              </>
            ) : section === 'Look' ? (
              <>
                <Heading level={2}>{tr('Il colore, la densità e il movimento di Qamille', 'Qamille’s colour, density and motion')}</Heading>
                <Column gap="xl">
                  <Text as="p" variant="muted">
                    {tr(
                      'Ogni scelta si applica subito, su questo computer. Chiaro, scuro o automatico si sceglie in Generali, alla voce Aspetto.',
                      'Every choice applies right away, on this computer. Light, dark or automatic is chosen in General, under Appearance.',
                    )}
                  </Text>
                  <LookSettings look={look} scheme={scheme} onChange={lookChanged} />
                </Column>
              </>
            ) : section === 'Accounts' ? (
              <>
                <Heading level={2}>{tr('I tuoi account email', 'Your email accounts')}</Heading>
                <Column gap="xl">
                  <AccountsSettings
                    workspace={workspace}
                    syncStatus={syncStatus}
                    googlePending={form.googlePending}
                    signInWithGoogle={(loginHint) => void signInWithGoogle(loginHint)}
                    googleGuide={professional ? undefined : showGoogleGuide}
                    openDrafts={openDrafts}
                    openCompute={() => showSection('Compute')}
                    // Called when a connection or a removal ends, which can be after these settings are closed.
                    changed={(connection) => props.current.changed(connection)}
                    notify={(message, error) => props.current.notify(message, error)}
                  />
                  <VaultSettings notify={notify} changed={changed} />
                  {!professional && (
                    <Disclosure
                      label={tr('Opzioni sviluppatore', 'Developer settings')}
                      open={form.developerSettings}
                      onOpenChange={(open) => (form.developerSettings = open)}
                    >
                      <Column gap="md">
                        <Text as="p" variant="muted">
                          {tr(
                            'Per usare un tuo progetto Google, inserisci ID e secret seguendo la guida. Puoi lasciarli vuoti solo se questa versione include già una configurazione Google.',
                            'To use your own Google project, enter its ID and secret following the guide. Leave them blank only if this version already includes a Google configuration.',
                          )}
                        </Text>
                        <FormField label={tr('ID client desktop di Google', 'Google desktop client ID')}>
                          <Input
                            ref={googleClientInput}
                            value={settings.google_client_id}
                            onChange={(e) => (form.settings.google_client_id = e.currentTarget.value)}
                            placeholder={tr('Il tuo ID client OAuth', 'Your OAuth client ID')}
                            disabled={form.googlePending}
                          />
                        </FormField>
                        {/* What is saved is said under the field, where it stays while one types (not a placeholder). */}
                        <FormField
                          label={tr('Client secret di Google', 'Google client secret')}
                          help={
                            workspace.has_google_secret
                              ? tr('Salvato in modo sicuro: lascia vuoto per mantenerlo.', 'Saved securely: leave it blank to keep it.')
                              : undefined
                          }
                        >
                          <Input
                            type="password"
                            value={form.googleSecret}
                            onChange={(e) => (form.googleSecret = e.currentTarget.value)}
                            autoComplete="off"
                            disabled={form.googlePending}
                          />
                        </FormField>
                        <Cluster>
                          <Button variant="secondary" disabled={form.busy || form.googlePending} onClick={() => void save()}>
                            {tr('Salva configurazione Google', 'Save Google configuration')}
                          </Button>
                        </Cluster>
                        <Text as="p" variant="muted">
                          {tr('Dopo il salvataggio, premi «Aggiungi account» e scegli Google.', 'After saving, select Add account and choose Google.')}
                        </Text>
                      </Column>
                    </Disclosure>
                  )}
                </Column>
              </>
            ) : section === 'Local storage' ? (
              <AccountStorage accounts={workspace.accounts} changed={changed} notify={notify} onDraft={reportDraft} />
            ) : section === 'Assistant' ? (
              <>
                <Heading level={2}>{tr('Scrittura e risposte', 'Writing and answers')}</Heading>
                <Column gap="xl">
                  <Text as="p" variant="muted">
                    {tr(
                      'Scegli dove elaborare riassunti e suggerimenti di scrittura.',
                      'Choose where summaries and writing suggestions are processed.',
                    )}
                  </Text>
                  {/* Above the provider list (lib/assistant-server.ts): the server changed its provider. */}
                  {reconsent && llmStatus?.kind === 'consent_needed' && (
                    <Note
                      tone="warning"
                      title={tr(reconsent.it, reconsent.en)}
                      actions={
                        <Button
                          variant="secondary"
                          onClick={() =>
                            void run(async () => {
                              const { url, label, external, consent_id } = llmStatus;
                              const saved = await call<boolean>('server_record_llm_consent', {
                                shown: { url, label, external, consent_id },
                              });
                              if (saved) sessionChanged();
                              setLlmStatus(await call<LlmStatus>('server_llm_status'));
                              if (!saved) throw new Error(tr('Il provider è cambiato. Controlla il nuovo provider.', 'The provider changed. Review the new provider.'));
                            }, tr('Provider confermato.', 'Provider confirmed.'))
                          }
                        >
                          {tr('Conferma', 'Confirm')}
                        </Button>
                      }
                    />
                  )}
                  <FieldGroup variant="quiet" aria-label={tr('Provider e modello', 'Provider and model')}>
                    <FieldRow
                      label="Provider"
                      help={
                        settings.ai_provider === 'QamilleServer'
                          ? tr(
                              'Usa il server collegato: non servono chiavi. Il testo da elaborare va a quel server.',
                              'Uses the connected server: no keys needed. The text to process goes to that server.',
                            )
                          : settings.ai_provider !== 'Offline'
                            ? tr(
                                'Un provider online riceve il testo che gli chiedi di elaborare.',
                                'An online provider receives the text you ask it to process.',
                              )
                            : undefined
                      }
                    >
                      <Select
                        value={settings.ai_provider}
                        onChange={(value) => {
                          if (value === settings.ai_provider) return;
                          settings.ai_provider = value as WorkspaceSettings['ai_provider'];
                          settings.ai_base_url = '';
                          settings.ai_model = '';
                          form.aiKey = '';
                        }}
                        items={providerItems}
                      />
                    </FieldRow>
                    {settings.ai_provider !== 'Offline' && settings.ai_provider !== 'QamilleServer' && (
                      <>
                        <FieldRow label={tr('Modello', 'Model')} layout="stack">
                          <Input
                            value={settings.ai_model}
                            onChange={(e) => (form.settings.ai_model = e.currentTarget.value)}
                            placeholder={tr('Nome del modello', 'Model name')}
                          />
                        </FieldRow>
                        <FieldRow label="Endpoint" layout="stack"
                          help={tr(`Destinazione: ${assistantEndpoint(settings)}`, `Destination: ${assistantEndpoint(settings)}`)}>
                          <Input
                            value={settings.ai_base_url}
                            onChange={(e) => {
                              form.settings.ai_base_url = e.currentTarget.value;
                              form.aiKey = '';
                            }}
                            placeholder="https://…"
                          />
                        </FieldRow>
                        {/* What is saved is said under the field, where it stays while one types (not a placeholder). */}
                        <FieldRow
                          label={tr('Chiave API', 'API key')}
                          layout="stack"
                          help={
                            keepKey
                              ? tr('Salvata in modo sicuro: lascia vuoto per mantenerla.', 'Saved securely: leave it blank to keep it.')
                              : workspace.has_ai_key
                                ? tr('Salvando la nuova destinazione rimuovi la chiave precedente. Inserisci una nuova chiave se necessaria.', 'Saving the new destination removes the previous key. Enter a new key if needed.')
                                : undefined
                          }
                        >
                          <Input
                            type="password"
                            value={form.aiKey}
                            onChange={(e) => (form.aiKey = e.currentTarget.value)}
                            autoComplete="off"
                          />
                        </FieldRow>
                      </>
                    )}
                  </FieldGroup>
                </Column>
                <SummarySettings workspace={workspace} />
              </>
            ) : section === 'Signatures' ? (
              <SignatureSettings workspace={workspace} changed={changed} notify={notify} />
            ) : section === 'Compute' ? (
              <ComputeSettings
                professional={professional}
                sessionChanged={() => {
                  sessionChanged();
                  props.current.changed();
                }}
                changed={() => props.current.changed()}
              />
            ) : section === 'Search' ? (
              <IndexingSettings professional={professional} />
            ) : section === 'Rules' ? (
              <RuleSettings workspace={workspace} version={rulesVersion} notify={notify} />
            ) : section === 'Contacts' ? (
              <ContactsSettings notify={notify} onDraft={reportDraft} />
            ) : section === 'Meetings' ? (
              // MeetingSettings edits the form's own fields (Svelte's bind:settings): the form is
              // a reactive store, so a write in place and a whole new value both land in it.
              <MeetingSettings
                professional={professional}
                settings={form.settings}
                onSettingsChange={(next: WorkspaceSettings) => Object.assign(form.settings, next)}
                notify={notify}
              />
            ) : (
              <>
                <Heading level={2}>{sectionName('Agent access')}</Heading>
                <Column gap="xl">
                  <Text as="p" variant="muted">
                    {tr(
                      'Decidi cosa possono fare gli assistenti esterni tramite la connessione MCP.',
                      'Control what external assistants can do through the MCP connection.',
                    )}
                  </Text>
                  <FieldGroup variant="quiet" aria-label={tr('Connessione MCP', 'MCP connection')}>
                    <FieldRow
                      label={tr('Livello di accesso', 'Access level')}
                      help={
                        <>
                          {tr("Avvia l'eseguibile desktop con", 'Start the desktop executable with')}{' '}
                          <Text mono>--mcp</Text>{' '}
                          {tr('per collegare un assistente.', 'to connect an assistant.')}
                        </>
                      }
                    >
                      <Select
                        value={settings.mcp_access}
                        onChange={(value) =>
                          (form.settings.mcp_access = value as WorkspaceSettings['mcp_access'])
                        }
                        items={accessItems}
                      />
                    </FieldRow>
                  </FieldGroup>
                  <McpSettings workspace={workspace} notify={notify} onDraft={reportDraft} />
                </Column>
              </>
            )}
          </div>
        </Page>
      </section>

      {form.googleDialog && (
        <GoogleSignInDialog
          pending={form.googlePending}
          error={form.googleError}
          hide={() => (form.googleDialog = false)}
          cancel={cancelGoogleSignIn}
          retry={() => void signInWithGoogle(form.googleHint)}
          setup={professional ? undefined : showGoogleGuide}
        />
      )}
      {form.nextSection && (
        <UnsavedDialog
          save={() => void leaveSection(true)}
          discard={() => void leaveSection(false)}
          stay={() => (form.nextSection = '')}
        />
      )}
      {form.googleGuide && (
        <GoogleSetupGuide
          close={() => (form.googleGuide = false)}
          configure={() => void configureGoogle()}
        />
      )}
    </>
  );
}
