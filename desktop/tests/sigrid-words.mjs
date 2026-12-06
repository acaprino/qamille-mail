// The words Qamille gives Sigrid's components, in Italian and English (src/ui/words.ts): each language is a whole set,
// an Italian word is not the English one left behind, every function word says a whole sentence, and the counted
// words agree with 1 and with 3. That the set is the one Sigrid asks for is `tsc`'s (src/ui/words.ts is a `Words`).
//   node --test tests/sigrid-words.mjs        (from desktop/)
import assert from 'node:assert/strict';
import test from 'node:test';
import { qamilleWords } from '../src/ui/words.ts';

const ENGLISH = qamilleWords(false);
const ITALIAN = qamilleWords(true);

// What each function word is called with, by path: a list of argument lists. A new function word has no entry here and
// fails «every function word has a sample», so nobody forgets to look at it.
const SAMPLES = {
  'workspace.pane': [[2]],
  'audio.timeOf': [['0:12', '1:30']],
  'audio.speed': [[1.5]],
  'transcript.jump': [['0:12'], ['0:12', 'Persona 1']],
  'transcript.speaker': [[1]],
  'workspace.close': [['Messaggi']],
  'workspace.moved': [['Messaggi', 2]],
  'workspace.reordered': [['Messaggi', 2, 4]],
  'terminal.overviewAt': [[3, 20]],
  'code.readOnly': [['Messaggio']],
  'graph.lineName': [['Bozza', 'Invio', false], ['Bozza', 'Invio', true, 'Revisione']],
  'common.closeNotice': [['Salvato']],
  'auth.continueWith': [['Google']],
  'auth.shortPassword': [[8]],
  'auth.sentText': [['alex@example.test']],
  'lightbox.count': [[2, 5]],
  'toolbar.count': [[2, 6]],
  'navPages.back': [['Impostazioni']],
  'pager.page': [[2, 6]],
  'chat.thought': [[undefined], [12]],
  'deck.left': [[0], [1], [4]],
  'graph.holds': [['Ordini', 3]],
  'graph.inGroup': [['Ordini']],
  'graph.moved': [['Ordini', 120, 40]],
  'graph.moreSteps': [[2]],
  'common.keysTogether': [[['Ctrl', 'K']]],
  'common.keysInSequence': [[['G', 'I']]],
  'colors.numbered': [[1], [18]],
  'date.nextDays': [[3]],
  'date.previous': [['month'], ['year'], ['decade']],
  'date.next': [['month'], ['year'], ['decade']],
  'duration.short': [[1, 30], [2, 0], [0, 5]],
  'labels.remove': [['lavoro']],
  'labels.added': [['lavoro']],
  'labels.pasted': [[1], [3]],
  'labels.removed': [['lavoro']],
  'labels.selected': [['lavoro']],
  'labels.count': [[1], [3]],
  'attachments.count': [[1], [3]],
  'attachments.openNamed': [['preventivo.pdf']],
  'attachments.removeNamed': [['preventivo.pdf']],
  'attachments.hint': [['25 MB']],
  'attachments.overLimit': [['25 MB']],
  'attachments.fileOverLimit': [['preventivo.pdf', '25 MB']],
  'attachments.filesOverLimit': [[3, '25 MB']],
  'viewer.page': [[2, 5]],
  'steps.summary': [[2, 4]],
  'progress.value': [[45, 100]],
  'list.more': [[2]],
  'table.sortBy': [['Dimensione']],
  'table.resizeColumn': [['Dimensione']],
  'graph.open': [['Lavoro']],
  'graph.close': [['Lavoro']],
  'graph.closed': [['Lavoro', 3]],
  'graph.add': [['Lavoro']],
  'graph.addAfter': [['Lavoro']],
  'graph.hides': [['Ordini', 1], ['Ordini', 12]],
  'graph.chosenToo': [['Registro']],
  'graph.leadsTo': [[['Lavoro']], [['Lavoro', 'Casa', 'Posta']]],
  'graph.comesFrom': [[['Lavoro']], [['Lavoro', 'Casa', 'Posta']]],
  'graph.onPath': [['Copia', [2]], ['Copia', [1, 2, 3]]],
  'graph.line': [['Lavoro', 'to'], ['Lavoro', 'from', 'ordine'], ['Lavoro', 'with']],
  'reorder.handle': [['Posta in arrivo']],
  'reorder.taken': [['Posta in arrivo', 2, 5]],
  'reorder.moved': [['Posta in arrivo', 3, 5]],
  'reorder.put': [['Posta in arrivo', 3, 5]],
  'reorder.back': [['Posta in arrivo']],
  'date.lastDays': [[7]],
  'attachments.retryNamed': [['preventivo.pdf']],
  'filters.rule': [[2]],
  'metric.trend': [['Posta']],
  'chart.seriesSummary': [[1, 1], [2, 12]],
  'chart.share': [['Posta', '12', '40']],
  'chart.heatmapDay': [['3 dicembre', '4']],
  'chart.heatmapSummary': [[1, 1], [12, 30]],
  'graph.nextIn': [['Non riuscito', 2]],
  'board.moveCard': [['Bozza']],
  'steering.nowOf': [['Più breve']],
  'steering.remove': [['Più breve']],
  'steering.hint': [['Ctrl + Invio']],
  'steering.taken': [[3]],
  'nav.open': [['Posta']],
  'nav.close': [['Posta']],
  'carousel.card': [[2, 5, 'Bozza']],
  'carousel.count': [[2, 5]],
  'schedule.more': [[3]],
  'schedule.dayOf': [[2, 7]],
  'schedule.resize': [['Riunione']],
  'schedule.addAt': [['3 dicembre, 10:00']],
  'schedule.complete': [['Riunione']],
  'schedule.titleWithMeta': [['Riunione', 'Sala Figma']],
  'documentTabs.close': [['Bozza']],
  'article.back': [[2]],
  'article.mark': [[2]],
  'avatarPicker.number': [['7']],
  'avatarPicker.selected': [['Volpe arancione']],
  'avatarPicker.option': [[2, 'Volpe arancione']],
  'widgetGrid.size': [['Calendario']],
};

// Words that are the same in both languages, by path. A word is listed here on purpose, with the reason.
const SAME = new Set([
  'auth.email', // «Email» is the same word in both languages
  'contact.email', // the same «Email» of the contact form
  'auth.password', // «Password» is the same word in both languages
  'mail.cc', // «Cc» is the same abbreviation in both languages
  'graph.moreSteps', // a sign and a number: «+2»
  'common.keysTogether', // «Ctrl + K»: a key combination reads the same
  'progress.value', // «45%»: a percentage reads the same
  'chart.share', // «Posta: 12, 40%»: a name, a value and a percentage
  'chart.heatmapDay', // «3 dicembre: 4»: a date and a value
  'schedule.titleWithMeta', // «Riunione, Sala Figma»: a title and its detail, joined by a comma
  'duration.short', // «1h 30m»: the same abbreviations
  'kinds.file', // «file» is the Italian word too
  'kinds.email',
  'kinds.link',
  'attachments.link',
  'viewer.zoom',
  'keys.ctrl', // the name of the key on the keyboard, in both languages
  'keys.cmd',
  'keys.alt',
  'colors.names.#9bb53a', // Lime
  'colors.names.#c64fb5', // Magenta
]);

/** Every path of `value`: strings and functions are leaves, objects are walked. */
function leaves(value, prefix = '') {
  const found = [];
  for (const [key, inner] of Object.entries(value)) {
    const at = prefix ? `${prefix}.${key}` : key;
    if (inner && typeof inner === 'object') found.push(...leaves(inner, at));
    else found.push([at, inner]);
  }
  return found;
}

const get = (value, at) => at.split('.').reduce((inside, key) => inside?.[key], value);

/** The text of a leaf: the word itself, or what a function word says for each sample. */
function said(words, at) {
  const leaf = get(words, at);
  if (typeof leaf !== 'function') return [leaf];
  return (SAMPLES[at] ?? []).map((args) => leaf(...args));
}

test('the two languages have the same words, of the same kind', () => {
  const kinds = (words) => leaves(words).map(([at, leaf]) => `${at} ${typeof leaf}`).sort();
  assert.deepEqual(kinds(ITALIAN), kinds(ENGLISH));
});

test('every function word has a sample, and says a whole sentence in both languages', () => {
  for (const [at, leaf] of leaves(ENGLISH)) {
    if (typeof leaf !== 'function') continue;
    assert.ok(SAMPLES[at]?.length, `${at}: add a sample to SAMPLES`);
    for (const words of [ENGLISH, ITALIAN]) {
      for (const text of said(words, at)) {
        assert.equal(typeof text, 'string', at);
        assert.ok(text.trim().length > 0, `${at} says nothing`);
        assert.ok(!/undefined|NaN|\[object/.test(text), `${at} says «${text}»`);
      }
    }
  }
});

test('every word is a non-empty text', () => {
  for (const words of [ENGLISH, ITALIAN]) {
    for (const [at, leaf] of leaves(words)) {
      if (typeof leaf === 'string') assert.ok(leaf.trim().length > 0 || at.startsWith('checklist'), `${at} is empty`);
    }
  }
});

test('Italian words differ from English ones', () => {
  for (const [at] of leaves(ENGLISH)) {
    if (SAME.has(at)) continue;
    assert.notDeepEqual(said(ITALIAN, at), said(ENGLISH, at), `${at} is still English`);
  }
});

test('counted words agree with 1 and with 3', () => {
  assert.equal(ITALIAN.labels.count(1), '1 etichetta');
  assert.equal(ITALIAN.labels.count(3), '3 etichette');
  assert.equal(ITALIAN.labels.pasted(1), '1 etichetta aggiunta');
  assert.equal(ITALIAN.labels.pasted(3), '3 etichette aggiunte');
  assert.equal(ITALIAN.attachments.count(1), '1 allegato');
  assert.equal(ITALIAN.attachments.count(3), '3 allegati');
  assert.equal(ENGLISH.labels.count(1), '1 label');
  assert.equal(ENGLISH.attachments.count(3), '3 attachments');
});

test('the calendar’s arrows follow lib/calendar-words.ts', () => {
  assert.equal(ITALIAN.date.previous('month'), 'Mese precedente');
  assert.equal(ITALIAN.date.next('month'), 'Mese successivo');
  assert.equal(ITALIAN.date.previous('year'), 'Anno precedente');
  assert.equal(ITALIAN.date.next('year'), 'Anno successivo');
  assert.equal(ITALIAN.date.previous('decade'), 'Pagina precedente');
  assert.equal(ITALIAN.date.next('decade'), 'Pagina successiva');
});

test('a language gives the same object every time', () => {
  assert.equal(qamilleWords(true), qamilleWords(true));
  assert.equal(qamilleWords(false), qamilleWords(false));
  assert.notEqual(qamilleWords(true), qamilleWords(false));
});
