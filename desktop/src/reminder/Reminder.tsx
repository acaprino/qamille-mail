import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { Card, Cell, Cluster, Dot, Text } from '../ui/Layout';
import { call, errorText } from '../lib/api';
import { setLanguageLocale, tr, useLanguage } from '../lib/i18n';
import { appearancePreference, resolvedAppearance, systemPrefersDark, type Appearance } from '../lib/appearance';
import { applyLook, savedLook } from '../theme/apply-look';
import { useReactive } from '../lib/store';
// Not Reminder.css: on Windows that name is the same file as the page's reminder.css.
import './Reminder.chips.css';

type Relative = { kind: 'in' | 'since'; minutes: number } | { kind: 'now' };
interface Chip {
  key: string;
  title: string;
  start: number;
  end: number;
  relative: Relative;
}
interface ReminderView {
  chips: Chip[];
  recording: boolean;
  dark: boolean;
  locale: string;
  time_zone: string;
}

export type ReminderProps = Record<string, never>;

/** A failed command shows its error in place of the commands for this long. */
const ERROR_MS = 6000;
/** The chip can appear under a click meant for another window: ignore it. */
const ARMED_AFTER_MS = 600;
const appeared = new Map<string, number>();
const armed = (chip: Chip) => Date.now() - (appeared.get(chip.key) ?? 0) >= ARMED_AFTER_MS;

/** Google and local events can have no title. */
const name = (chip: Chip) => chip.title || tr('Riunione senza titolo', 'Untitled meeting');

function when(relative: Relative): string {
  if (relative.kind === 'now') return tr('adesso', 'now');
  const m = relative.minutes;
  return relative.kind === 'in' ? tr(`tra ${m} min`, `in ${m} min`) : tr(`iniziata da ${m} min`, `started ${m} min ago`);
}

export default function Reminder() {
  useLanguage();
  const s = useReactive(() => ({
    view: { chips: [], recording: false, dark: false, locale: '', time_zone: '' } as ReminderView,
    appearance: appearancePreference() as Appearance,
    systemDark: systemPrefersDark(),
    busy: null as string | null,
    errors: {} as Record<string, string>,
    // Read by Narrator when a chip appears: the window never takes the focus (INV-004).
    announcement: '',
  }));

  function apply(next: ReminderView) {
    const fresh = next.chips.filter((chip) => !appeared.has(chip.key));
    for (const chip of fresh) appeared.set(chip.key, Date.now());
    s.view = next;
    setLanguageLocale(next.locale || navigator.language);
    if (fresh.length)
      s.announcement = fresh
        .map((chip) => tr(`Riunione ${name(chip)} ${when(chip.relative)}`, `Meeting ${name(chip)} ${when(chip.relative)}`))
        .join('. ');
  }

  function clock(seconds: number): string {
    try {
      return new Intl.DateTimeFormat(s.view.locale || undefined, {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: s.view.time_zone || undefined,
      }).format(seconds * 1000);
    } catch {
      return new Date(seconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  }

  async function join(chip: Chip, record: boolean) {
    if (s.busy || !armed(chip)) return;
    s.busy = chip.key;
    try {
      apply(await call<ReminderView>('reminder_join', { key: chip.key, record }));
    } catch (e) {
      s.errors[chip.key] = errorText(e);
      setTimeout(() => {
        delete s.errors[chip.key];
        void close(chip);
      }, ERROR_MS);
    } finally {
      s.busy = null;
    }
  }

  async function close(chip: Chip, fromClick = false) {
    if (fromClick && !armed(chip)) return;
    try {
      apply(await call<ReminderView>('reminder_dismiss', { key: chip.key }));
    } catch {
      // The engine drops the chip on its next check anyway.
    }
  }

  useEffect(() => {
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const paint = () => {
      s.systemDark = colorScheme.matches;
      applyLook(document.documentElement, savedLook(), resolvedAppearance(s.appearance, s.systemDark));
    };
    const appearanceChanged = (event: StorageEvent) => {
      if (event.key === 'qamille:appearance') {
        s.appearance = appearancePreference();
        paint();
      }
      // The look chosen in the main window (Settings) reaches this one too.
      if (event.key === 'qamille:look') paint();
    };
    paint();
    colorScheme.addEventListener('change', paint);
    window.addEventListener('storage', appearanceChanged);
    let stop: (() => void) | undefined;
    let alive = true;
    void listen<ReminderView>('reminder-changed', (event) => apply(event.payload)).then((unlisten) => {
      if (alive) stop = unlisten;
      else unlisten();
    });
    void call<ReminderView>('reminder_view').then(apply).catch(() => {});
    // Esc on a chip the user has clicked into is "later", like its ×.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !s.view.chips.length) return;
      const focused = document.activeElement?.closest<HTMLElement>('[data-chip]')?.dataset.chip;
      const chip = s.view.chips.find((c) => c.key === focused) ?? s.view.chips[0];
      event.preventDefault();
      void close(chip);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      alive = false;
      colorScheme.removeEventListener('change', paint);
      window.removeEventListener('storage', appearanceChanged);
      window.removeEventListener('keydown', onKeyDown);
      stop?.();
    };
  }, []);

  return (
    <>
      <Text srOnly role="alert">
        {s.announcement}
      </Text>
      {s.view.chips.map((chip) => (
        <section
          key={chip.key}
          // design-check-ignore-next-line own-class: the 52px slot of the native window (reminders.rs CHIP_HEIGHT)
          className="chip"
          data-chip={chip.key}
          aria-label={tr(`Promemoria: ${name(chip)}`, `Reminder: ${name(chip)}`)}
        >
          <Card pad="xs">
          <Cluster wrap={false}>
          {/* Attention now, not a status (Sigrid keeps the accent for the action, the selection, today and focus). */}
          <Dot tone="spot" />
          <Cell grow>
            <Text variant="strong" truncate>{name(chip)}</Text>
            {s.errors[chip.key] ? (
              // Under the name, in the place of the time, while the commands are gone: the whole row for one line, cut
              // where it ends, its whole as the hint.
              <Text variant="note" tone="danger" truncate role="alert">
                {s.errors[chip.key]}
              </Text>
            ) : (
              <Text variant="note" truncate>
                {clock(chip.start)}–{clock(chip.end)} · {when(chip.relative)}
              </Text>
            )}
          </Cell>
          {!s.errors[chip.key] && (
            <Cluster wrap={false}>
              <Button variant="primary" disabled={s.busy === chip.key} onClick={() => join(chip, false)}>
                {tr('Entra', 'Join')}
              </Button>
              <Button
                variant="secondary"
                disabled={s.busy === chip.key || s.view.recording}
                title={s.view.recording ? tr('Registrazione già in corso', 'A recording is already in progress') : undefined}
                onClick={() => join(chip, true)}
              >
                <Icon name="mic" size={16} />
                {tr('Entra e registra', 'Join and record')}
              </Button>
              <Button
                variant="icon"
                aria-label={tr('Chiudi', 'Close')}
                title={tr('Chiudi', 'Close')}
                disabled={s.busy === chip.key}
                onClick={() => close(chip, true)}
              >
                <Icon name="close" size={16} />
              </Button>
            </Cluster>
          )}
          </Cluster>
          </Card>
        </section>
      ))}
    </>
  );
}
