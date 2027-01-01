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
  'index.html': 'ADM', 'app.js': 'ADM', Composer: 'KBD-05', MailList: 'KBD-03 KBD-04',
  Reader: 'REG KBD', SearchBar: 'KBD-01', Commands: 'KBD-02 KEY-02', LookSettings: 'GUI-050',
  'browser-guards.ts': 'KEY-09', 'appearance.ts': 'GUI-011',
};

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
  return { cases, flows, sources, references };
}
