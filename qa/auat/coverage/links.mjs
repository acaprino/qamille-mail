import assert from 'node:assert/strict';
import { playbook } from '../engine/core/playbook.mjs';
import { recipes } from '../parts/recipes.mjs';

// References are starting points for review, not assertions about every control in a file.
const extra = {
  App: 'KBD KEY WIN', WindowControls: 'WIN TRAY', 'background.rs': 'TRAY', 'native_feel.rs': 'KEY-09', 'window_shell.rs': 'WIN-04',
  'row-menu.ts': 'QQU-010 QQU-013 QQU-019 QQU-021 QQU-022', 'shortcut-guard.ts': 'KBD KEY',
  ConnectMailbox: 'GUI-005 GUI-051', HistoryUnreadDialog: 'OLD', LegacyLocalNotice: 'CPU-07',
  MessageContent: 'GUI-015 QQU-016', OriginalDialog: 'QQU-022 QQU-024', PecFields: 'QQU-008',
  PecStatus: 'QQU-008 QQU-023', RecipientLine: 'GUI-015', RuleDialog: 'REG QQU-013 QQU-014',
  RuleSettings: 'REG QQU-014 QQU-015', SavedSearchDialog: 'QQU-010 QQU-011 QQU-012',
  SearchPanel: 'GUI-027 GUI-028 QQU-010', SendReviewDialog: 'QQU-004 QQU-007 QQU-009',
  SignaturePosition: 'GUI-033 GUI-035', UpdateNotice: 'REC-07', Settings: 'IND REG',
  IndexingSettings: 'IND IDX', AddFromMail: 'RUB-03', ContactFieldsEditor: 'RUB-04 GUI-039',
  GoogleWait: 'RUB-12 RUB-13', RecipientInput: 'GUI-031', MeetingHeader: 'GUI-044 GUI-046',
  MeetingNoTranscript: 'QRI-040', MeetingNotice: 'QRI-041', MeetingPane: 'GUI-044',
  MeetingProgress: 'QRI-041 QRI-042', MeetingRowItem: 'QRI-033 GUI-044', MeetingSummary: 'GUI-044',
  MeetingTranscript: 'GUI-044 QRI-036', DeviceName: 'GUI-001 GUI-003', Reminder: 'REM QRI-021 QRI-022 QRI-023',
  'i18n.ts': 'QPO-002 QPO-003 WIN-06', 'saved-file.ts': 'GUI-022 GUI-024', Composer: 'KBD-05', MailList: 'KBD-03 KBD-04',
  Reader: 'REG KBD', SearchBar: 'KBD-01 FLT', SearchFilters: 'FLT', Commands: 'KBD-02 KEY-02', LookSettings: 'GUI-050',
  'browser-guards.ts': 'KEY-09', 'appearance.ts': 'GUI-011',
};

// More specific than sharing a component. Keep section-only associations out of this list.
const commands = [
  ['index.html', /data-view="(users|llm|embedding|transcription|models)"|id="lock"/, 'ADM-01'],
  ['index.html', /id="users-section"/, 'ADM-01.01'],
  ['index.html', /id="llm-section"/, 'ADM-01.02'],
  ['index.html', /id="embedding-section"/, 'ADM-01.03'],
  ['index.html', /id="transcription-section"/, 'ADM-01.04'],
  ['index.html', /id="models-section"/, 'ADM-01.05'],
  ['index.html', /href="#content"/, 'ADM-10'],
  ['index.html', /id="key-/, 'ADM-02'],
  ['index.html', /id="refresh"/, 'ADM-05 ADM-08'],
  ['index.html', /id="new-(user|username)/, 'ADM-07 ADM-08'],
  ['index.html', /id="new-(email|max)"/, 'ADM-08'],
  ['index.html', /id="secret-close"/, 'ADM-08 ADM-15'],
  ['index.html', /id="llm-(builtin-model|cap|reset)"|name="llm-provider" value="(?:none|builtin)"/, 'ADM-19'],
  ['index.html', /id="models-refresh"/, 'ADM-04'],
  ['index.html', /id="llm-(?:form|refresh|save|model|key|key-remove|allowed|cap|base-url)"|name="llm-provider" value="openai-compatible"/, 'ADM-09.01'],
  ['index.html', /id="embedding-(?:form|refresh|save|model|key|key-remove|dimensions|query-template|document-template|base-url)"|name="embedding-provider" value="openai-compatible"/, 'ADM-09.02'],
  ['index.html', /name="embedding-provider" value="builtin"|id="embedding-(save|refresh)"/, 'ADM-21.01'],
  ['index.html', /id="transcription-(?:form|refresh|save|model|key|key-remove|base-url)"|name="transcription-provider" value="openai-compatible"/, 'ADM-09.03'],
  ['index.html', /name="transcription-provider" value="builtin"|id="transcription-(save|refresh)"/, 'ADM-21.02'],
  ['app.js', /Cancella|Gestisci/, 'ADM-06 ADM-16'],
  ['app.js', /init event.key/, 'ADM-06'],
  ['app.js', /event.repeat/, 'ADM-16'],
  ['app.js', /maxEditor event.key/, 'ADM-11.01'],
  ['app.js', /text: 'Annulla'/, 'ADM-11.02'],
  ['index.html', /id="secret-copy"/, 'ADM-15'],
  ['app.js', /Massimo di dispositivi/, 'ADM-11 ADM-12'],
  ['app.js', /Predefinito|text: 'Salva'/, 'ADM-12'],
  ['app.js', /Riattiva|Disattiva/, 'ADM-13'],
  ['app.js', /Revoca/, 'ADM-14'],
  ['app.js', /Reimposta password/, 'ADM-15'],
  ['app.js', /className .*'guarded'/, 'ADM-06 ADM-16'],
  ['app.js', /Installa/, 'ADM-17 ADM-18 ADM-20'],
  ['app.js', /Rimuovi/, 'ADM-18'],
  ['WindowControls.tsx', /onMinimize|onMaximizeToggle|onClose/, 'WIN-03'],
  ['window_shell.rs', /VK_SPACE/, 'WIN-04'],
  ['background.rs', /tray:show/, 'TRAY-03'],
  ['background.rs', /tray:quit/, 'TRAY-04'],
  ['shortcut-guard.ts', /Numpad|Digit0/, 'KEY-08'],
  ['App.tsx', /toLowerCase\(\) === 'k'/, 'KBD-01 KBD-02'],
  ['App.tsx', /toLowerCase\(\) === 'z'/, 'KBD-04'],
  ['App.tsx', /toLowerCase\(\) === 'n'/, 'KBD-05.01'],
  ['App.tsx', /toLowerCase\(\) === 'r'/, 'KBD-05.02'],
  ['App.tsx', /toLowerCase\(\) === 'e'/, 'KBD-04'],
  ['App.tsx', /ArrowDown/, 'KBD-03'],
  ['SearchFilters.tsx', /onapply\(compose|t\('Applica'/, 'FLT-01 FLT-02 FLT-03 FLT-04 FLT-06 FLT-07 FLT-08 FLT-09 FLT-10'],
  ['SearchFilters.tsx', /t\('Data', 'Date'/, 'FLT-09'],
  ['SearchFilters.tsx', /Intervallo di date incluso/, 'FLT-10'],
  ['SearchFilters.tsx', /t\('Azzera'|Qualsiasi data|Qualsiasi cartella|Indifferente/, 'FLT-06'],
  ['SearchFilters.tsx', /setRadius|± giorni/, 'FLT-04'],
  ['SearchFilters.tsx', /type\.toUpperCase/, 'FLT-03'],
  ['RuleSettings.tsx', /Sposta su|Sposta giù/, 'REG-01 REG-02'],
  ['RuleSettings.tsx', /Elimina/, 'REG-03 REG-04'],
  ['Reminder.tsx', /event.key/, 'REM-03'],
  ['HistoryUnreadDialog.tsx', /Lascia così|Segna come letti/, 'OLD-01 OLD-02 OLD-03'],
  ['IndexingSettings.tsx', /Includi Spam/, 'IDX-01'],
  ['row-menu.ts', /reply|forward/, 'QPO-008'],
  ['row-menu.ts', /'archive'/, 'GUI-021'],
  ['row-menu.ts', /'rule'/, 'QQU-013'],
  ['row-menu.ts', /'original'/, 'QQU-022'],
  ['row-menu.ts', /'edit'|'delete'|'up'|'down'/, 'QQU-010'],
];

export function checkPairs(cases, flows) {
  const sources = new Map();
  const journeys = cases.filter(c => c.unit === 'flussi');
  const previews = cases.filter(c => c.unit.startsWith('percorsi-'));
  assert.equal(previews.length, journeys.length);
  assert.equal(previews.length, flows.length);
  const remaining = new Set(flows.map(f => f.id));
  for (const original of journeys) {
    const id = original.id.replace(/^UX-/, 'GUI-');
    const sample = previews.find(c => c.id === id);
    const slug = original.title.split(' · ').at(-1);
    const flow = flows.find(f => f.id === slug);
    assert.ok(flow && remaining.delete(slug) && sample?.run, original.id + ' missing or duplicated');
    assert.equal(sample.texts[0], 'il percorso Sample "' + slug + '" di ' + original.id);
    assert.equal(sample.texts[1], 'completo ' + flow.steps.length + (flow.steps.length === 1 ? ' passaggio' : ' passaggi') + ' della ricetta');
    assert.equal(original.kinds.filter(t => t === 'Action').length, flow.steps.length, id);
    for (const file of flow.sources) {
      if (!sources.has(file)) sources.set(file, []);
      sources.get(file).push(original.id, id);
    }
  }
  return sources;
}

export async function links() {
  const { cases } = await playbook(undefined, [], true);
  const flows = await recipes();
  const sources = checkPairs(cases, flows);
  const references = {};
  for (const [component, selectors] of Object.entries(extra)) {
    references[component] = selectors.split(' ').flatMap(key => {
      const match = cases.filter(c => c.base === key || c.base.startsWith(key + '-'));
      assert.ok(match.length, component + ' → ' + key);
      return match.map(c => c.id);
    });
  }
  const ids = new Set(cases.flatMap(c => [c.id, c.base]));
  for (const [, , selection] of commands) for (const id of selection.split(' ')) assert.ok(ids.has(id), id);
  const specific = (file, description) => commands
    .filter(([name, pattern]) => file.endsWith('/' + name) && pattern.test(description))
    .flatMap(([, , selection]) => selection.split(' '));
  return { cases, flows, sources, references, specific };
}
