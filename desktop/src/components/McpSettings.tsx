import { useEffect, useRef } from 'react';
import Button from '../ui/Button';
import { Disclosure, FieldGroup, FieldRow } from '../ui/Field';
import Icon from '../ui/Icon';
import { Cluster, Column, Loading, Section, Skeleton, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Select from '../ui/Select';
import Switch from '../ui/Switch';
import { call, desktop, errorText } from '../lib/api';
import { tr } from '../lib/i18n';
import { useSectionDraft, type SectionDraft } from '../lib/section-draft';
import { useReactive } from '../lib/store';
import type { Workspace } from '../lib/types';
import AssistantInstallers from './AssistantInstallers';
import { Input, Textarea } from '../ui/Input';

type Profile = {
  access: 'ReadOnly' | 'Triage' | 'Send';
  account_ids: number[] | null;
  calendar_ids: string[] | null;
  ai_execute: boolean;
  permanent_delete: boolean;
};
type Configuration = { profiles: Record<string, Profile>; worker_autostart: boolean };

export type McpSettingsProps = {
  workspace: Workspace;
  notify: (message: string, error?: boolean) => void;
  /** The edits not saved yet: the settings ask before they are lost. */
  onDraft: (draft: SectionDraft | null) => void;
};

/** A plain deep copy, also of the reactive proxies (structuredClone cannot copy a Proxy). */
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export default function McpSettings({ workspace, notify, onDraft }: McpSettingsProps) {
  // Read after an await and from handlers: always the current props.
  const props = useRef({ workspace, notify });
  props.current = { workspace, notify };
  const state = useReactive(() => ({
    config: { profiles: {}, worker_autostart: false } as Configuration,
    clientConfig: '',
    running: false,
    busy: false,
    ready: false,
    loadError: '',
    initial: '',
    loadedProfileName: null as string | null,
    profileName: 'default',
    calendars: '',
    profile: {
      access: workspace.settings.mcp_access,
      account_ids: null,
      calendar_ids: null,
      ai_execute: false,
      permanent_delete: false,
    } as Profile,
  }));

  const snapshot = () => JSON.stringify([state.profile, state.calendars]);
  const dirty = () => state.ready && !!state.initial && state.initial !== snapshot();
  const validProfile = () => /^[A-Za-z0-9_-]{1,80}$/.test(state.profileName);
  async function load() {
    state.ready = false;
    state.loadedProfileName = null;
    state.loadError = '';
    if (!desktop) {
      selectProfile();
      state.ready = true;
      return;
    }
    try {
      const value = await call<{
        config: Configuration;
        worker_running: boolean;
        client_config: unknown;
      }>('mcp_configuration');
      state.config = value.config;
      state.running = value.worker_running;
      state.clientConfig = JSON.stringify(value.client_config, null, 2);
      selectProfile();
      state.ready = true;
    } catch (e) {
      state.loadError = errorText(e);
      props.current.notify(state.loadError, true);
    }
  }
  function selectProfile() {
    state.loadedProfileName = null;
    try {
      state.profile = copy(
        Object.hasOwn(state.config.profiles, state.profileName) ? state.config.profiles[state.profileName] : {
          access: props.current.workspace.settings.mcp_access,
          account_ids: null,
          calendar_ids: null,
          ai_execute: false,
          permanent_delete: false,
        },
      );
      state.calendars = state.profile.calendar_ids?.join('\n') || '';
      state.loadedProfileName = state.profileName;
      state.initial = snapshot();
      state.loadError = '';
    } catch (e) {
      state.loadError = errorText(e);
      props.current.notify(state.loadError, true);
    }
  }
  function toggleAccount(id: number, checked: boolean) {
    const ids = new Set(state.profile.account_ids || []);
    if (checked) ids.add(id);
    else ids.delete(id);
    state.profile.account_ids = [...ids];
  }
  async function save(): Promise<boolean> {
    if (
      !desktop ||
      !state.ready ||
      state.busy ||
      state.loadedProfileName !== state.profileName ||
      !validProfile()
    )
      return false;
    state.busy = true;
    try {
      const sent = snapshot();
      const next = copy(state.config);
      const current = copy(state.profile);
      current.calendar_ids =
        current.calendar_ids === null
          ? null
          : state.calendars
              .split(/[\n,]+/)
              .map((v) => v.trim())
              .filter(Boolean);
      next.profiles = { ...next.profiles, [state.profileName]: current };
      await call('save_mcp_configuration', { config: next });
      state.config = next;
      state.initial = sent;
      props.current.notify(tr('Permessi assistenti salvati', 'Assistant permissions saved'));
      return !dirty();
    } catch (e) {
      props.current.notify(errorText(e), true);
      return false;
    } finally {
      state.busy = false;
    }
  }
  useSectionDraft(desktop && dirty(), { save, discard: selectProfile }, onDraft);
  // A new worker reports itself a moment after its start, or never when it closes at once.
  async function workerStarted(): Promise<boolean> {
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if ((await call<{ worker_running: boolean }>('mcp_configuration')).worker_running) return true;
    }
    return false;
  }
  async function start() {
    if (!desktop || !state.ready || state.busy || dirty() || state.loadError) return;
    state.busy = true;
    try {
      await call('start_mcp_worker');
      state.running = await workerStarted();
      if (state.running) props.current.notify(tr('Processo in background avviato', 'Background worker started'));
      else props.current.notify(tr('Il processo in background si è chiuso subito dopo l’avvio.', 'The background worker closed right after its start.'), true);
    } catch (e) {
      props.current.notify(errorText(e), true);
    } finally {
      state.busy = false;
    }
  }
  useEffect(() => {
    void load();
  }, []);

  const { profile } = state;
  return (
    <>
      <Section level={3} icon={<Icon name="link" size={16} />} title={tr('Connessione MCP', 'MCP connection')} gap="md">
        <Text as="p" variant="muted">
          {tr(
            'Collega un assistente alla posta, alle bozze e al calendario. Il livello di accesso generale qui sopra resta il limite massimo.',
            'Connect an assistant to mail, drafts and calendars. The general access level above remains the maximum permission.',
          )}
        </Text>
        {state.ready ? (
          <>
            <FieldGroup variant="quiet" aria-label={tr('Permessi del profilo', 'Profile permissions')}>
              <FieldRow label={tr('Profilo assistente', 'Assistant profile')}>
                <Input
                  value={state.profileName}
                  disabled={state.busy || dirty()}
                  onChange={(e) => {
                    if (state.busy || dirty()) return;
                    state.profileName = e.currentTarget.value;
                    selectProfile();
                  }}
                  placeholder="default"
                />
              </FieldRow>
              <FieldRow label={tr('Permesso del profilo', 'Profile permission')}>
                <Select
                  value={profile.access}
                  onChange={(value) => (state.profile.access = value as Profile['access'])}
                  items={[
                    { value: 'ReadOnly', label: tr('Solo lettura', 'Read only') },
                    { value: 'Triage', label: tr('Organizzazione e bozze', 'Organize and draft') },
                    {
                      value: 'Send',
                      label: tr('Invio e calendario remoto', 'Send and remote calendar'),
                    },
                  ]}
                />
              </FieldRow>
              <FieldRow label={tr('Tutti gli account', 'All accounts')}>
                <Switch
                  checked={profile.account_ids === null}
                  onChange={(on) => (state.profile.account_ids = on ? null : [])}
                />
              </FieldRow>
              {profile.account_ids !== null &&
                workspace.accounts.map((account) => (
                  <FieldRow key={account.id} label={account.email}>
                    <Switch
                      checked={profile.account_ids?.includes(account.id) ?? false}
                      onChange={(on) => toggleAccount(account.id, on)}
                    />
                  </FieldRow>
                ))}
              <FieldRow label={tr('Tutti i calendari', 'All calendars')}>
                <Switch
                  checked={profile.calendar_ids === null}
                  onChange={(on) => (state.profile.calendar_ids = on ? null : [])}
                />
              </FieldRow>
              {profile.calendar_ids !== null && (
                <FieldRow
                  layout="stack"
                  label={tr('Calendari consentiti', 'Allowed calendars')}
                  help={tr('Uno per riga; vuoto = nessuno.', 'One per line; empty = none.')}
                >
                  <Textarea
                    rows={2}
                    value={state.calendars}
                    onChange={(e) => (state.calendars = e.currentTarget.value)}
                    placeholder={'local\nprimary'}
                  />
                </FieldRow>
              )}
              <FieldRow
                label={tr(
                  'Consenti elaborazione AI di messaggi e meeting',
                  'Allow AI processing of messages and meetings',
                )}
              >
                <Switch
                  checked={profile.ai_execute}
                  onChange={(on) => (state.profile.ai_execute = on)}
                />
              </FieldRow>
              <FieldRow
                label={tr(
                  'Consenti eliminazione definitiva delle bozze',
                  'Allow permanent deletion of drafts',
                )}
              >
                <Switch
                  checked={profile.permanent_delete}
                  onChange={(on) => (state.profile.permanent_delete = on)}
                />
              </FieldRow>
            </FieldGroup>
            {!validProfile() && (
              <Note tone="error" title={tr(
                'Scegli un nome di 1–80 caratteri con lettere latine, numeri, trattini o trattini bassi.',
                'Use 1–80 letters A–Z, digits, hyphens or underscores for the profile name.',
              )} />
            )}
            {dirty() && (
              <Note title={tr(
                'Usa «Salva permessi assistenti» o scarta i permessi prima di cambiare profilo, avviare il processo o installare un assistente. «Salva modifiche» riguarda le altre impostazioni.',
                'Use “Save assistant permissions” or discard permissions before switching profiles, starting the worker or installing an assistant. “Save changes” applies to other settings.',
              )} actions={
                <Button variant="secondary" disabled={state.busy} onClick={selectProfile}>
                  {tr('Scarta modifiche ai permessi', 'Discard permission changes')}
                </Button>
              } />
            )}
            {/* `worker_autostart` stays in the configuration, which saves it as loaded: it starts nothing. */}
            <Text as="p" variant="muted">
              {tr(
                'Il worker non serve più all’accesso: con «Avvia Qamille all’accesso» (Impostazioni → Generali) Qamille parte nell’area di notifica e invia da sé.',
                'The worker is no longer needed at sign-in: with “Start Qamille at Windows sign-in” (Settings → General) Qamille starts in the notification area and sends by itself.',
              )}
            </Text>
            <Text as="p" variant="muted" role="status">
              {state.running
                ? tr('Processo in background attivo', 'Background worker running')
                : tr('Processo in background fermo', 'Background worker stopped')}
            </Text>
            {/* Both outline: the page's one solid action is the Settings «Save changes» above (Sigrid R3). */}
            <Cluster>
              <Button
                variant="secondary"
                disabled={state.busy || !desktop || dirty() || !!state.loadError}
                onClick={() => void start()}
              >
                {tr('Avvia background', 'Start background worker')}
              </Button>
              <Button
                variant="secondary"
                disabled={
                  state.busy ||
                  !desktop ||
                  state.loadedProfileName !== state.profileName ||
                  !validProfile()
                }
                onClick={() => void save()}
              >
                {tr('Salva permessi assistenti', 'Save assistant permissions')}
              </Button>
            </Cluster>
            {state.clientConfig && (
              <Disclosure
                label={tr(
                  'Configurazione da copiare nel client MCP',
                  'Configuration to copy into the MCP client',
                )}
              >
                <Column gap="sm">
                  <Text as="div" pre mono>
                    {state.clientConfig}
                  </Text>
                  <Text as="p" variant="muted">
                    {tr(
                      'Per un profilo diverso da default aggiungi --mcp-profile e il nome del profilo agli argomenti.',
                      'For a profile other than default, add --mcp-profile and the profile name to the arguments.',
                    )}
                  </Text>
                </Column>
              </Disclosure>
            )}
          </>
        ) : (
          !state.loadError && (
            <Loading label={tr('Caricamento permessi…', 'Loading permissions…')}>
              <Column gap="md">
                <Skeleton width="70%" line />
                <Skeleton width="45%" line />
              </Column>
            </Loading>
          )
        )}
        {state.loadError && (
          <Note
            tone="error"
            title={state.loadError}
            actions={
              <Button
                variant="secondary"
                disabled={state.busy || !desktop}
                onClick={() => void load()}
              >
                {tr('Ricarica permessi', 'Reload permissions')}
              </Button>
            }
          />
        )}
      </Section>
      {state.ready && !state.busy && !state.loadError && !dirty() && validProfile() && (
        <AssistantInstallers key={state.profileName} profile={state.profileName} notify={notify} />
      )}
    </>
  );
}
