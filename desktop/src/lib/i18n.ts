import { backendTextEnglish, backendTextItalian } from './backend-text';
import { failureItalian } from './failure-text';
import { vaultText } from './vault';
import { readPreference, savePreference } from './preferences';
import { reactive, useStore } from './store';

// Interface language. It defaults to the regional format's language, and can be
// chosen separately on this device, so date formats and words stay independent.
export type LanguageChoice = 'auto' | 'it' | 'en';

function storedChoice(): LanguageChoice {
  const value = readPreference('ui-language');
  return value === 'it' || value === 'en' ? value : 'auto';
}

// The language state lives in a store: a component that shows translated words re-renders when it
// changes because the root (App) subscribes with `useLanguage()` and every child renders under it.
export const language = reactive({
  choice: storedChoice(),
  locale: typeof navigator !== 'undefined' ? navigator.language : 'en-US',
});

/** Re-renders the calling component when the interface language changes. */
export function useLanguage(): boolean {
  useStore(language);
  return isItalian();
}

export function languageChoice(): LanguageChoice {
  return language.choice;
}

export function setLanguageChoice(value: LanguageChoice): void {
  language.choice = value;
  savePreference('ui-language', value);
  syncDocumentLanguage();
}

export function setLanguageLocale(value: string): void {
  language.locale = value;
  syncDocumentLanguage();
}

/** The name of an address book: the backend writes it in Italian («Locale», «Posta · a@b», «Google · altri · a@b»). */
export function bookLabel(label: string): string {
  if (isItalian()) return label;
  if (label === 'Locale') return 'Local';
  return label.replace(/^Google · altri · /, 'Google · other · ').replace(/^Posta · /, 'Mail · ');
}
export function isItalian(): boolean {
  return language.choice === 'auto'
    ? language.locale.toLowerCase().startsWith('it')
    : language.choice === 'it';
}

export function tr(it: string, en: string): string {
  return isItalian() ? it : en;
}

// Text written by the Rust backend, shown in the interface language. The messages of the
// credentials vault have their own texts (vault.ts, phase 3, Task 7).
export function backendText(message: string): string {
  if (typeof message === 'string' && isItalian()) message = message.split('\n').map((line) => vaultText(line, true)).join('\n');
  return isItalian() ? backendTextItalian(message) : backendTextEnglish(message);
}

/**
 * One failure of the backend, in the interface language, with its code when it has one. In Italian a sentence with no
 * translation is never shown alone. A sentence that the interface wrote stays out of here: it is already in its language.
 */
export function failureText(message: string, code?: string): string {
  return isItalian() ? failureItalian(message, code) : backendText(message);
}

// For values that may be mail or document content: only a whole single-line value
// can be a fixed backend message, so longer content is never rewritten.
export function fixedBackendText(value: string): string {
  return value.includes('\n') ? value : backendText(value);
}

/**
 * A sentence of a document engine in the interface language. The engines are updated on their own: in Italian one with
 * no translation here becomes `otherwise`, never their English.
 */
export function engineText(message: string, otherwise: string): string {
  const shown = fixedBackendText(message);
  // One its engine wrote in Italian also comes back unchanged, but it has an English text.
  const known = shown !== message || backendTextEnglish(message) !== message;
  return isItalian() && !known ? otherwise : shown;
}

const FOLDERS: Record<string, [string, string]> = {
  Inbox: ['Posta in arrivo', 'Inbox'],
  Tasks: ['Da fare', 'To do'],
  Snoozed: ['Posticipati', 'Snoozed'],
  Waiting: ['In attesa', 'Waiting'],
  Drafts: ['Bozze', 'Drafts'],
  Sent: ['Inviati', 'Sent'],
  Archive: ['Archivio', 'Archive'],
  Trash: ['Cestino', 'Trash'],
  Spam: ['Spam', 'Spam'],
  Calendar: ['Calendario', 'Calendar'],
  Contacts: ['Rubrica', 'Contacts'],
  Meetings: ['Riunioni', 'Meetings'],
  Assistant: ['Assistente', 'Assistant'],
  Activity: ['Attività', 'Activity'],
  Settings: ['Impostazioni', 'Settings'],
};
const SECTIONS: Record<string, [string, string]> = {
  Priority: ['Urgenti', 'Urgent'],
  New: ['Nuovi', 'New'],
  Notifications: ['Notifiche', 'Notifications'],
  Newsletters: ['Newsletter', 'Newsletters'],
  Pins: ['Fissati', 'Pins'],
  // The two groups of «Da fare».
  Dated: ['Con una data', 'With a date'],
  Someday: ['Un giorno', 'Someday'],
};
const CATEGORIES: Record<string, [string, string]> = {
  Priority: ['Urgente', 'Urgent'],
  Personal: ['Personale', 'Personal'],
  Notification: ['Notifica', 'Notification'],
  Newsletter: ['Newsletter', 'Newsletter'],
  Invitation: ['Invito', 'Invitation'],
};
function labelFrom(table: Record<string, [string, string]>, key: string): string {
  const entry = table[key];
  return entry ? tr(entry[0], entry[1]) : key;
}
export const folderLabel = (folder: string) =>
  folder.startsWith('label:') ? folder.slice(6) : labelFrom(FOLDERS, folder);
export const sectionLabel = (section: string) => labelFrom(SECTIONS, section);
export const categoryLabel = (category: string) => labelFrom(CATEGORIES, category);

function syncDocumentLanguage(): void {
  if (typeof document !== 'undefined') document.documentElement.lang = isItalian() ? 'it' : 'en';
}

syncDocumentLanguage();
