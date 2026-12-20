import { useEffect } from 'react';
import MailtoSettings from './MailtoSettings';
import NotificationSettings from './NotificationSettings';
import { SettingRow } from '../ui/Field';
import Icon from '../ui/Icon';
import { Column, Section } from '../ui/Layout';
import Note from '../ui/Note';
import Switch from '../ui/Switch';
import { call, errorText } from '../lib/api';
import { tr } from '../lib/i18n';
import { useReactive } from '../lib/store';

type AutostartStatus = { enabled: boolean; supported: boolean };

/** Settings → General → Windows: what Qamille does as a Windows app (src-tauri/src/background.rs).
 *  Shown only in the desktop app. Each opening of the section mounts it again, so start at sign-in is
 *  read from Windows every time: Task Manager can turn it off behind Qamille's back. */
export default function DesktopSettings() {
  const state = useReactive(() => ({
    closeToTray: true,
    autostart: { enabled: false, supported: false } as AutostartStatus,
    busy: true,
    error: '',
  }));

  useEffect(() => {
    let current = true;
    void Promise.all([call<boolean>('close_to_tray_get'), call<AutostartStatus>('autostart_status')])
      .then(([closeToTray, autostart]) => {
        if (!current) return;
        state.closeToTray = closeToTray;
        state.autostart = autostart;
        state.busy = false;
      })
      .catch((error) => current && (state.error = errorText(error)));
    return () => {
      current = false;
    };
  }, []);

  async function setCloseToTray(on: boolean) {
    const previous = state.closeToTray;
    state.error = '';
    state.busy = true;
    state.closeToTray = on;
    try {
      await call('close_to_tray_set', { on });
    } catch (error) {
      state.closeToTray = previous;
      state.error = errorText(error);
    } finally {
      state.busy = false;
    }
  }
  async function setAutostart(enabled: boolean) {
    state.error = '';
    state.busy = true;
    try {
      state.autostart = await call<AutostartStatus>('autostart_set', { enabled });
    } catch (error) {
      state.error = errorText(error);
      // What Windows has now, whatever failed.
      state.autostart = await call<AutostartStatus>('autostart_status').catch(() => state.autostart);
    } finally {
      state.busy = false;
    }
  }

  const closeLabel = tr('Chiudendo la finestra, Qamille resta nell’area di notifica', 'Closing the window keeps Qamille in the notification area');
  const autostartLabel = tr('Avvia Qamille all’accesso a Windows, nell’area di notifica', 'Start Qamille at Windows sign-in, in the notification area');
  // Each choice applies at once (no «Save changes»): Sigrid's SettingRow, its switch named by the row's name.
  return (
    <Section level={3} icon={<Icon name="device" size={16} />} title="Windows">
      <Column gap="xs">
        {state.error && <Note tone="error" title={state.error} />}
        <SettingRow
          label={closeLabel}
          description={tr(
            'Così invia i messaggi programmati, mostra i promemoria e riceve la posta anche a finestra chiusa. Per uscire usa Esci dal menu dell’icona o dal menu della finestra (Alt+Spazio).',
            'It keeps sending scheduled messages, showing reminders and receiving mail with the window closed. To quit, use Quit in the icon’s menu or in the window menu (Alt+Space).',
          )}
          control={<Switch aria-label={closeLabel} checked={state.closeToTray} disabled={state.busy} onChange={(on) => void setCloseToTray(on)} />}
        />
        <NotificationSettings />
        {state.autostart.supported && (
          <SettingRow
            label={autostartLabel}
            description={tr(
              'Si può spegnere anche da Gestione attività, scheda App di avvio.',
              'It can also be turned off in Task Manager, Startup apps.',
            )}
            control={
              <Switch
                aria-label={autostartLabel}
                checked={state.autostart.enabled}
                disabled={state.busy}
                onChange={(on) => void setAutostart(on)}
              />
            }
          />
        )}
        <MailtoSettings />
      </Column>
    </Section>
  );
}
