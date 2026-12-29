// Search: what is on this computer, the filters, the operators, and Gmail's own search for what is not here.
import { addresses, words } from '../support/fake-google/mime.mjs';
import { compose } from '../support/fake-google/index.mjs';
import { assert, FRIEND, ME, OTHER, until } from '../support/live-app.mjs';
import { ALBA, BRUNO, date, pdf } from './dati.mjs';
import { answering } from './posta.mjs';

const field = (app) => app.page.getByRole('searchbox', { name: 'Cerca email', exact: true });
const value = (app) => field(app).inputValue();
const rows = (app) => app.page.locator('.mail-row');
const panel = (app) => app.page.locator('#search-filters-popover');
async function search(app, query) {
  await field(app).fill(query);
  await field(app).press('Enter');
}
/** The list holds `yes` and nothing of `no`. */
async function found(app, yes, no = []) {
  for (const subject of yes) await app.row(subject).first().waitFor();
  for (const subject of no) await until(`no «${subject}»`, async () => !(await app.row(subject).count()));
}
/** The same search until it finds: the words of a text or of an attachment are there once it is indexed. */
const indexed = (app, query, subject) => until(`«${query}» finds «${subject}»`, async () => {
  await search(app, query);
  await app.page.waitForTimeout(800);
  return app.row(subject).first().isVisible();
}, { timeout: 90000, every: 1500 });
/** Runs a search and leaves the field empty for the next step. */
const searching = (run) => async (app) => {
  await app.folder('Posta in arrivo');
  try { await run(app); } finally {
    await field(app).fill('');
    await field(app).press('Enter');
    await app.page.keyboard.press('Escape');
  }
};

// Five messages of this area, all called «Zefiro …», each with something the others lack: subject -> days ago.
const DAYS = { primo: 0, città: 0, bollettino: 1, tabella: 3, lontano: 40 };
const NAMES = Object.keys(DAYS);
const ALL = NAMES.join(' ');
const CARLA = 'carla.blu@example.invalid';
const LABEL = 'Cantiere/Perù';
const within = (from, to) => NAMES.filter((name) => date(-DAYS[name]) >= from && date(-DAYS[name]) <= to).join(' ');
const listed = async (app, query) => (await app.invoke('list_mail', { query: { folder: 'Inbox', account_id: null, threads: false, offset: 0, limit: 100, search: query, sort: 'date' } }));
/** Exactly these of the five are in the list, whatever their order. */
const gives = (app, names, query = '') => until(`${query} gives «${names}»`, async () => {
  const shown = (await rows(app).allInnerTexts()).join('\n');
  return NAMES.filter((name) => shown.includes(`Zefiro ${name}`)).join(' ') === names;
});
async function all(app) { await search(app, 'Zefiro'); await gives(app, ALL, 'Zefiro'); }
async function arrive(app) {
  const post = (name, { labels = ['\\Inbox'], flags = ['\\Seen'], ...more } = {}) => {
    const when = new Date(Date.now() - DAYS[name] * 86_400_000 - NAMES.indexOf(name) * 1000);
    app.box.add(compose({ from: BRUNO, to: ALBA, subject: `Zefiro ${name}`, body: 'Buongiorno.', date: when, ...more }), { labels, flags, date: when });
  };
  post('primo', { body: 'La libreria è di noce.', flags: [] });
  post('città', { from: `Carla Blu <${CARLA}>`, cc: 'Dario Rosa <dario.rosa@example.invalid>', labels: ['\\Inbox', LABEL], flags: ['\\Seen', '\\Flagged'], files: [{ name: 'Però n° 7.pdf', type: 'application/pdf', bytes: pdf('Totale noleggio 321 euro') }] });
  post('bollettino', { from: 'Bottega <novita@example.invalid>', headers: { 'List-Unsubscribe': '<mailto:basta@example.invalid>' } });
  // A file nobody can read keeps the results «parziali»: the search on the server stays on offer.
  post('tabella', { to: `${ALBA}, Carla Blu <${CARLA}>`, files: [{ name: 'conti.csv', type: 'text/csv', bytes: Buffer.from('voce;euro\ntetto;12') }, { name: 'lucidi.pptx', type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', bytes: Buffer.from('non è una presentazione') }] });
  post('lontano', { body: 'Zefiro soffia. Zefiro tace.' });
  await app.button('Sincronizza posta').click();
  const { items } = await until('the five messages', async () => { const page = await listed(app, 'Zefiro'); return page.items.length === 5 && page; }, { timeout: 90000 });
  const idOf = (name) => items.find((m) => m.subject === `Zefiro ${name}`).id;
  // Gmail's API has no IMAP \Answered flag. Answer through the outbox without adding another search hit.
  const id = idOf('lontano');
  const draft = await app.invoke('create_draft', { accountId: null, replyTo: id, forward: false });
  const subject = 'Risposta da lontano';
  const saved = await app.invoke('save_draft', { draft: { ...draft, subject, body: '<p>Grazie Bruno.</p>', quote: '' }, importLeaseIds: [] });
  await app.invoke('queue_draft_action', { id: saved.id, expectedRevision: saved.updated, action: 'send', sendAt: null, accepted: [] });
  assert.deepEqual((await app.sent(subject)).to, [FRIEND]);
  await until('the original is marked as answered', async () => (await app.invoke('read_mail', { id })).replied);
  const act = (name, action, at = null) => app.invoke('mail_action', { id: idOf(name), action, value: at });
  await act('città', 'pin');
  await act('tabella', 'setDue', `${date(5)}T09:00`);
  await act('lontano', 'snooze', `${date(5)}T09:00`);
  await act('bollettino', 'markAsDone');
}

/** The form of the filters, filled in by `fill` and applied. */
async function form(app) {
  await field(app).click();
  const apply = app.button('Applica', panel(app));
  if (!(await apply.isVisible())) await panel(app).getByRole('button', { name: 'Filtri avanzati' }).click();
  await apply.waitFor();
  return panel(app);
}
/** Each row: what is filled in, the operator it must write beside «Zefiro», the messages left (none given: only the operator). */
async function filters(app, table) {
  for (const [fill, operator, names] of table) {
    await all(app);
    const scope = await form(app);
    await fill(scope);
    await app.button('Applica', scope).click();
    await until(`${operator} in the query`, async () => (await value(app)) === `Zefiro ${operator}`);
    if (names !== undefined) await gives(app, names, operator);
  }
}
async function pickDay(app, day) {
  const card = app.page.locator('[data-slot="date-field-content"]');
  await card.waitFor();
  const cell = card.locator(`[data-part="table-cell-trigger"][data-view="day"][data-value="${day}"]:not([data-outside-range])`);
  if (!(await cell.count())) {
    const middle = await card.locator('[data-part="table-cell-trigger"][data-view="day"]').nth(15).getAttribute('data-value');
    await card.locator(`[data-part="${day < middle ? 'prev' : 'next'}-trigger"]`).first().click();
  }
  await cell.click();
}

const details = (app) => app.button(/^(Non la trovo|Risultati parziali)$/).click();
// After a search that was stopped the same button goes on from there.
const onServer = (app) => app.button(/^(Cerca sul server|Altri risultati dal server)$/);
const asked = (app) => app.google.requests.filter((r) => r.path.endsWith('/messages') && r.query.has('q')).length;

export default [
  ['Le parole trovano il messaggio dal testo e dall’oggetto, senza accenti e in qualsiasi ordine', searching(async (app) => {
    await arrive(app);
    await search(app, 'scrivania');
    await found(app, ['Benvenuta in studio'], ['Contratto firmato', 'Zefiro primo']);
    await indexed(app, 'perche no', 'Caffè perché no');
    await indexed(app, 'noce libreria', 'Zefiro primo');
    await found(app, [], ['Zefiro città']);
    await search(app, 'primo zefiro');
    await gives(app, 'primo');
    await search(app, '"primo zefiro"');
    await gives(app, '');
  })],
  ['Un trattino fra spazi è punteggiatura, attaccato a una parola la esclude', searching(async (app) => {
    for (const [query, names] of [['Zefiro - città', 'città'], ['Zefiro primo -', 'primo']]) {
      await search(app, query);
      await gives(app, names, query);
    }
    // Only a text that was read can be said not to hold a word: «tabella», with a file nobody can read, stays out and
    // the results are called partial.
    await indexed(app, 'zefiro noce', 'Zefiro primo');
    await indexed(app, 'zefiro buongiorno', 'Zefiro bollettino');
    await indexed(app, 'zefiro tace', 'Zefiro lontano');
    await search(app, 'Zefiro -città');
    await gives(app, 'primo bollettino lontano', 'Zefiro -città');
    await app.button('Risultati parziali').waitFor();
  })],
  ['Gli operatori scritti a mano: persone, oggetto, testo, allegati, etichetta, cartella, OR ed esclusione', searching(async (app) => {
    // Each row differs from the one before: a list that did not change fails.
    for (const [query, names] of [
      [`from:${CARLA}`, 'città'], [`to:${CARLA}`, 'tabella'], ['cc:dario.rosa@example.invalid', 'città'],
      ['subject:primo', 'primo'], ['filename:però', 'città'], ['body:libreria', 'primo'],
      ['type:csv', 'tabella'], ['type:pdf', 'città'], ['has:presentation', 'tabella'], ['has:document', 'città'], ['has:spreadsheet', 'tabella'], ['has:attachment', 'città tabella'],
      ['category:newsletter', 'bollettino'], [`label:"${LABEL}"`, 'città'], ['in:archive', 'bollettino'], [`tag:"${LABEL}"`, 'città'], ['in:inbox', 'primo città tabella lontano'],
      ['(subject:primo OR subject:lontano)', 'primo lontano'], ['-subject:primo', 'città bollettino tabella lontano'], ['subject:primo subject:lontano', ''], [`account:${ME}`, ALL],
    ]) { await search(app, `Zefiro ${query}`); await gives(app, names, query); }
  })],
  ['Gli operatori di stato e di data', searching(async (app) => {
    const [d, m, y] = date(-3).split('-').reverse();
    for (const [query, names] of [
      ['is:unread', 'primo'], ['is:read', 'città bollettino tabella lontano'], ['is:starred', 'città'], ['is:snoozed', 'lontano'], ['is:pinned', 'città'], ['is:task', 'tabella'], ['is:done', 'bollettino'], ['is:unreplied', 'primo città bollettino tabella'],
      [`on:${date(-3)}`, 'tabella'], ['older_than:2w', 'lontano'], [`on:${d}/${m}/${y}`, 'tabella'], ['newer_than:2d', 'primo città bollettino'], [`between:${date(-5)}..${date(-2)}`, 'tabella'],
      [`after:${date(-5)} before:${date(0)}`, 'bollettino tabella'], [`around:${date(-3)}/1d`, 'tabella'],
    ]) { await search(app, `Zefiro ${query}`); await gives(app, names, query); }
  })],
  ['I filtri rapidi: Non letti, Con allegato, Oggi, Ultimi 7 giorni, Fissati, Da fare', searching(async (app) => {
    await all(app);
    await field(app).click();
    for (const [name, operator, names] of [
      ['Non letti', 'is:unread', 'primo'], ['Con allegato', 'has:attachment', 'città tabella'], ['Oggi', `on:${date(0)}`, within(date(0), date(0))],
      ['Ultimi 7 giorni', `between:${date(-6)}..${date(0)}`, within(date(-6), date(0))], ['Fissati', 'is:pinned', 'città'], ['Da fare', 'is:task', 'tabella'],
    ]) {
      const chip = panel(app).getByRole('button', { name, exact: true });
      await chip.click();
      await until(`${name} is on`, async () => (await chip.getAttribute('aria-pressed')) === 'true' && (await value(app)) === `Zefiro ${operator}`);
      await gives(app, names, name);
      await chip.click();
      await until(`${name} is off`, async () => (await chip.getAttribute('aria-pressed')) === 'false' && (await value(app)) === 'Zefiro');
      await gives(app, ALL, 'Zefiro');
    }
  })],
  ['Filtri avanzati: Da, A, Allegato e «Altri filtri»', searching(async (app) => {
    const text = (label, words) => (scope) => scope.getByLabel(label, { exact: true }).fill(words);
    const more = (fill) => async (scope) => { await scope.getByRole('button', { name: 'Altri filtri' }).click(); await fill(scope); };
    const pick = (label, option) => (scope) => app.choose(label, option, scope);
    await filters(app, [
      [text('Da', CARLA), `from:${CARLA}`, 'città'],
      [text('Da', `${CARLA}, novita@example.invalid`), `(from:${CARLA} OR from:novita@example.invalid)`, 'città bollettino'],
      [text('A', CARLA), `to:${CARLA}`, 'tabella'],
      [pick('Allegato', 'Con un allegato'), 'has:attachment', 'città tabella'],
      [async (scope) => { await pick('Allegato', 'Nome del file')(scope); await text('Il nome contiene', 'conti')(scope); }, 'filename:conti', 'tabella'],
      [async (scope) => { await pick('Allegato', 'Tipo di file')(scope); await pick('Tipo', 'PDF')(scope); }, 'type:pdf', 'città'],
      [more(text('Oggetto contiene', 'lontano')), 'subject:lontano', 'lontano'],
      [more(text('Testo contiene', 'libreria')), 'body:libreria', 'primo'],
      [more(text('Persona in copia', 'dario.rosa@example.invalid')), 'cc:dario.rosa@example.invalid', 'città'],
      [more(text('Etichetta', LABEL)), `label:${LABEL}`, 'città'],
      [more(pick('Account', new RegExp(ME))), `account:${ME}`, ALL],
    ]);
  })],
  ['Filtri avanzati: ogni scelta di «Quando», con il calendario e «± giorni»', searching(async (app) => {
    const today = date(0);
    const monthEnd = new Date(Date.parse(`${today.slice(0, 7)}-01T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const monthStart = `${monthEnd.slice(0, 7)}-01`;
    const when = (option, then = () => {}) => async (scope) => { await app.choose('Quando', option, scope); await then(scope); };
    const open = (scope) => scope.locator('[data-slot="date-field"]').click();
    await filters(app, [
      [when('Oggi'), `on:${today}`, within(today, today)],
      [when('Ieri'), `on:${date(-1)}`, 'bollettino'],
      [when('Ultimi 7 giorni'), `between:${date(-6)}..${today}`, within(date(-6), today)],
      [when('Mese scorso'), `between:${monthStart}..${monthEnd}`, within(monthStart, monthEnd)],
      [when('Giorno preciso', async (scope) => { await open(scope); await pickDay(app, date(-3)); }), `on:${date(-3)}`, 'tabella'],
      [when('Intervallo', async (scope) => { await open(scope); await pickDay(app, date(-5)); await pickDay(app, date(-2)); }), `between:${date(-5)}..${date(-2)}`, 'tabella'],
      [when('Intorno a una data', (scope) => scope.getByLabel('± giorni', { exact: true }).fill('1')), `around:${today}/1d`, within(date(-1), date(1))],
    ]);
  })],
  ['Filtri avanzati: ogni «Stato»', searching(async (app) => {
    await filters(app, [
      ['Da leggere', 'unread', 'primo'], ['Letta', 'read', 'città bollettino tabella lontano'], ['Speciale', 'starred', 'città'], ['Fissata', 'pinned', 'città'],
      ['Posticipata', 'snoozed', 'lontano'], ['Senza risposta', 'unreplied', 'primo città bollettino tabella'], ['Completata', 'done', 'bollettino'], ['Da fare', 'task', 'tabella'],
    ].map(([option, state, names]) => [(scope) => app.choose('Stato', option, scope), `is:${state}`, names]));
  })],
  ['Filtri avanzati: ogni «Cartella» e ogni «Categoria»', searching(async (app) => {
    const category = (option) => async (scope) => { await scope.getByRole('button', { name: 'Altri filtri' }).click(); await app.choose('Categoria', option, scope); };
    await filters(app, [
      ...[['Posta in arrivo', 'inbox', 'primo città tabella lontano'], ['Inviata', 'sent', ''], ['Archivio', 'archive', 'bollettino'], ['Spam', 'spam', ''], ['Cestino', 'trash', ''], ['Tutta la posta', 'anywhere', ALL]]
        .map(([option, folder, names]) => [(scope) => app.choose('Cartella', option, scope), `in:${folder}`, names]),
      ...[['Newsletter', 'newsletter', 'bollettino'], ['Personale', 'personal'], ['Urgente', 'priority'], ['Notifica', 'notification'], ['Invito', 'invitation', ''], ['Risposta a un invito', 'invitation_response', '']]
        .map(([option, kind, names]) => [category(option), `category:${kind}`, names]),
    ]);
  })],
  ['«Azzera» svuota tutti i filtri e lascia le parole', searching(async (app) => {
    await search(app, `Zefiro from:${CARLA} has:attachment is:starred in:inbox label:"${LABEL}" on:${date(0)}`);
    await gives(app, within(date(0), date(0)).includes('città') ? 'città' : '');
    let scope = await form(app);
    assert.equal(await scope.getByLabel('Da', { exact: true }).inputValue(), CARLA);
    assert.equal(await scope.getByLabel('Etichetta', { exact: true }).inputValue(), LABEL);
    await app.button('Azzera', scope).click();
    assert.equal(await scope.getByLabel('Da', { exact: true }).inputValue(), '');
    await app.button('Applica', scope).click();
    await until('only the word is left', async () => (await value(app)) === 'Zefiro');
    await gives(app, ALL, 'Zefiro');
  })],
  ['«Ordina per» nei filtri e sopra i risultati cambia l’ordine', searching(async (app) => {
    const first = (name) => until(`«${name}» is first`, async () => (await rows(app).first().innerText()).includes(`Zefiro ${name}`));
    await all(app);
    await first('primo');
    await app.choose('Ordina per', 'Più pertinenti', await form(app));
    await first('lontano'); // the word is three times in it
    await app.choose('Ordina per', 'Automatico', panel(app));
    await first('primo');
    await app.page.keyboard.press('Escape');
    await panel(app).waitFor({ state: 'hidden' });
    await search(app, `Zefiro around:${date(-3)}/60d`);
    await first('tabella');
    for (const [option, name] of [['Più recenti', 'primo'], ['Pertinenza', 'lontano'], ['Più vicine', 'tabella']]) {
      await app.choose('Ordina per', option);
      await first(name);
    }
  })],
  ['I filtri applicati si modificano e si tolgono; «Copia ricerca» copia gli operatori', searching(async (app) => {
    const [d, m, y] = date(-3).split('-').reverse();
    await search(app, `Zefiro on:${d}/${m}/${y}`);
    await gives(app, 'tabella');
    await field(app).click();
    await panel(app).getByRole('button', { name: 'Mostra operatori' }).click();
    await app.button('Copia ricerca', panel(app)).click();
    await until('the query in the clipboard', async () => (await app.clipboard()) === `Zefiro on:${date(-3)}`);

    await search(app, `Zefiro from:${CARLA} has:attachment`);
    await gives(app, 'città');
    await field(app).click();
    const applied = panel(app).getByRole('group', { name: 'Filtri applicati' });
    await app.button(`Da: ${CARLA}`, applied).click();
    await panel(app).getByLabel('Da', { exact: true }).fill(FRIEND);
    await app.button('Applica', panel(app)).click();
    await gives(app, 'tabella');
    await field(app).click();
    await app.button('Rimuovi Contiene: attachment', applied).click();
    await until('the filter is out of the query', async () => (await value(app)) === `Zefiro from:${FRIEND}`);
    await gives(app, 'primo tabella lontano');
  })],
  ['«Ricerche recenti» ripete una ricerca, «Persone» cerca chi si scrive di più', searching(async (app) => {
    await search(app, 'Zefiro type:csv');
    await gives(app, 'tabella');
    await search(app, '');
    await app.row('Contratto firmato').first().waitFor();
    await field(app).click();
    await panel(app).getByRole('list', { name: 'Ricerche recenti' }).getByRole('button', { name: 'Zefiro type:csv' }).click();
    await until('the search is back', async () => (await value(app)) === 'Zefiro type:csv');
    await gives(app, 'tabella');
    await search(app, '');
    await field(app).click();
    await panel(app).getByRole('region', { name: 'Persone' }).getByRole('button').first().click();
    const chosen = await until('a person in the query', async () => (await value(app)).match(/^from:(.+)$/)?.[1]);
    const written = {};
    for (const email of [ME, OTHER]) for (const { mime, labels, place } of app.google.mailbox(email).messages) {
      if (place === 'all' && labels.has('\\Sent')) for (const to of new Set(['to', 'cc'].flatMap((name) => addresses(mime.get(name))).map((a) => a.email.toLowerCase()))) if (![ME, OTHER].includes(to)) written[to] = (written[to] ?? 0) + 1;
    }
    assert.equal(written[chosen], Math.max(...Object.values(written)), `${chosen} of ${JSON.stringify(written)}`);
    await until('only messages from them', async () => {
      const items = (await listed(app, `from:${chosen}`)).items;
      return items.every((item) => item.from_addr === chosen) && (await rows(app).count()) === Math.min(items.length, 20);
    });
  })],
  ['Ctrl+K, la tavolozza, le frecce, Tab, Esc, «Cancella la ricerca» e «Filtri di ricerca»', searching(async (app) => {
    const { page } = app;
    const focus = (what, on) => until(`the focus is on ${what}`, () => page.evaluate((name) => [document.activeElement?.getAttribute('aria-label'), document.activeElement?.textContent?.trim()].includes(name), on));
    const ready = async () => { await panel(app).waitFor(); await focus('the field', 'Cerca email'); };
    const closed = () => panel(app).waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+k');
    await ready();
    await page.keyboard.press('ArrowDown');
    await focus('the first filter', 'Non letti');
    await page.keyboard.press('Escape');
    await closed();
    await focus('the field', 'Cerca email');
    await field(app).click();
    await ready();
    await page.keyboard.press('Tab');
    await focus('the first filter', 'Non letti');
    await page.keyboard.press('Escape');
    await closed();
    await page.keyboard.press('Control+Shift+K');
    await page.getByRole('option', { name: 'Cerca nella posta' }).first().click();
    await ready();

    await search(app, 'Zefiro type:csv');
    await closed();
    await gives(app, 'tabella');
    await app.button('Filtri di ricerca').click();
    await ready();
    await page.keyboard.press('Escape');
    await closed();
    assert.equal(await value(app), 'Zefiro type:csv');
    await page.keyboard.press('Escape');
    await until('the field is empty', async () => (await value(app)) === '');
    await app.row('Contratto firmato').first().waitFor();
    await search(app, 'Zefiro type:csv');
    await gives(app, 'tabella');
    await app.button('Cancella la ricerca').click();
    await until('the field is empty', async () => (await value(app)) === '');
    await app.row('Contratto firmato').first().waitFor();
  })],
  ['«Non la trovo»: ogni proposta allarga la ricerca e «Annulla modifica» la rimette com’era', searching(async (app) => {
    const day = date(-3);
    for (const [query, before, proposal, after, names] of [
      [`around:${day}/1d`, 'tabella', 'Prova 14 giorni prima e dopo', `around:${day}/14d`, 'primo città bollettino tabella'],
      [`on:${day}`, 'tabella', 'Cerca anche nei 6 giorni prima e dopo', `around:${day}/6d`, 'primo città bollettino tabella'],
      [`between:${date(-4)}..${day}`, 'tabella', 'Allarga il periodo di 7 giorni per lato', `between:${date(-11)}..${date(4)}`, 'primo città bollettino tabella'],
      [`from:${CARLA}`, 'città', 'Cerca la persona anche tra i destinatari', `(from:${CARLA} OR to:${CARLA} OR cc:${CARLA})`, 'città tabella'],
      ['subject:libreria', '', 'Cerca le parole anche nel testo', '(subject:libreria OR body:libreria)', 'primo'],
    ]) {
      await search(app, `Zefiro ${query}`);
      await gives(app, before, query);
      await details(app);
      await app.button(proposal).click();
      await until(`the query becomes ${after}`, async () => (await value(app)) === `Zefiro ${after}`);
      await gives(app, names, after);
      await app.button('Annulla modifica').click();
      await until('the query is back', async () => (await value(app)) === `Zefiro ${query}`);
      await gives(app, before, query);
    }
    // Alba's account does not hold it; the other one, when it is connected, does.
    await search(app, `"Solo per lo studio" account:${ME}`);
    await until('nothing in this account', async () => !(await rows(app).count()));
    await details(app);
    await app.button('Cerca in tutti gli account').click();
    await until('every account is searched', async () => (await value(app)) === '"Solo per lo studio"');
    if ((await app.invoke('workspace_snapshot')).accounts.some((a) => a.email === OTHER)) await found(app, ['Solo per lo studio']);
  })],
  ['«Annulla ricerca sul server» la ferma, «Cerca sul server» porta ciò che Gmail trova, «Includi Spam e Cestino» lo ritrova', searching(async (app) => {
    // The mail in Spam is not on this computer. Gmail answers on the name of a recipient and without accents.
    app.box.add(compose({ from: BRUNO, to: 'Carla Blu <c.b@example.invalid>', subject: 'Premio alla città', body: 'Hai vinto.' }), { labels: [], place: 'spam' });
    await search(app, 'in:spam vinto subject:citta to:"Carla Blu"');
    await until('nothing here', async () => !(await rows(app).count()));
    const before = asked(app);
    app.google.gmail.fail({ method: 'messages.list', email: ME, hold: true });
    try {
      await details(app);
      await onServer(app).click();
      await until('Gmail is holding the search response', () => app.google.held.length && asked(app) > before);
      await app.button('Annulla ricerca sul server').click();
      await app.page.waitForTimeout(500); // the stop reaches the app before Gmail answers
    } finally {
      app.google.release();
    }
    await app.button('Annulla ricerca sul server').waitFor({ state: 'hidden', timeout: 60000 });
    const cancelled = asked(app);
    assert.equal(cancelled, before + 1);
    assert.equal(await app.row('Premio alla città').count(), 0);
    // What a person asked for is not an error.
    assert.equal(await app.page.getByText('Ricerca sul server annullata').count(), 0);
    await onServer(app).click();
    await app.row('Premio alla città').first().waitFor({ timeout: 60000 });
    assert.ok(asked(app) > cancelled);
    await app.page.keyboard.press('Escape');

    await search(app, 'Premio');
    await until('Spam is left out', async () => !(await app.row('Premio alla città').count()));
    await details(app);
    await app.button('Includi Spam e Cestino').click();
    await until('Spam is in the query', async () => (await value(app)) === 'Premio in:anywhere');
    await app.row('Premio alla città').first().waitFor();
  })],
  ['Un messaggio di anni fa si trova e si apre', searching(async (app) => {
    await search(app, 'tegole marsigliesi');
    const row = app.row('Preventivo del tetto').first();
    await row.waitFor({ timeout: 5000 }).catch(() => {});
    if (!(await row.isVisible())) {
      await details(app);
      await onServer(app).click();
      await row.waitFor({ timeout: 60000 });
      await app.page.keyboard.press('Escape');
    }
    await app.open('Preventivo del tetto');
    await app.reader.getByText('Le tegole marsigliesi costano di più.').waitFor();
  })],
  ['«Altri risultati dal server» arriva in fondo e «Mostra altri messaggi» li mostra tutti', searching(async (app) => {
    // Gmail gives fifty results at a time, the list twenty.
    await search(app, 'Vecchio');
    await app.row('Vecchio messaggio 1').first().waitFor();
    await details(app);
    let before = asked(app);
    await app.button('Cerca sul server').click();
    await app.button('Altri risultati dal server').waitFor({ timeout: 60000 });
    assert.ok(asked(app) > before);
    before = asked(app);
    await app.button('Altri risultati dal server').click();
    await until('the last page is asked for', () => asked(app) > before, { timeout: 60000 });
    const { total } = await until('nothing is left on the server', async () => { const page = await listed(app, 'Vecchio'); return page.search.coverage === 'complete' && page; }, { timeout: 60000 });
    await app.button(/server$/).waitFor({ state: 'hidden' });
    assert.ok(total >= 70, `${total} results`);
    await app.page.keyboard.press('Escape');
    const more = app.button('Mostra altri messaggi');
    while (await more.isVisible()) {
      const shown = await rows(app).count();
      await more.click();
      await until('more rows', async () => (await rows(app).count()) > shown);
    }
    assert.equal(await rows(app).count(), total);
    await app.row('Vecchio messaggio 70').waitFor();
  })],
  ['Una ricerca scritta male lo dice e «Cerca come testo» la salva', searching(async (app) => {
    await search(app, 'subject:(Benvenuta');
    await app.page.getByText('Correggi la ricerca').waitFor();
    await app.button('Cerca come testo').click();
    await app.page.getByText('Correggi la ricerca').waitFor({ state: 'hidden' });
    assert.equal(await value(app), '"subject:(Benvenuta"');
    await until('no message holds those words', async () => !(await rows(app).count()));
  })],
  ['Il testo dentro un allegato si trova', searching(async (app) => {
    await indexed(app, 'Saldo entro venerdì', 'Contratto firmato');
    await found(app, [], ['Benvenuta in studio']);
    // The text of a PDF is read by the Qamille server, which this program does not have: Gmail, which reads it too, finds it.
    const { box } = app;
    const real = box.matches;
    box.matches = (message, query) => real.call(box, message, query) || (query === 'noleggio 321' && words(message.mime.get('subject')) === 'Zefiro città');
    try {
      await search(app, 'noleggio 321');
      await until('nothing on this computer', async () => !(await rows(app).count()));
      await details(app);
      await onServer(app).click();
      await app.row('Zefiro città').first().waitFor({ timeout: 60000 });
      await app.page.keyboard.press('Escape');
    } finally { delete box.matches; }
  })],
  // Gmail lists a message without its files, and the index reads them later: 38 seconds in the run of 29 December 2026.
  ['Un allegato non ancora letto rende i risultati parziali, e «Cerca sul server» lo trova', searching(async (app) => {
    const index = (await app.invoke('indexing_status')).find((row) => row.account === ME);
    const configure = (enabled) => app.invoke('configure_indexing', { accountId: index.account_id, enabled, retryPartial: false });
    if (index.progress.enabled) await configure(false);
    try {
      app.box.add(compose({ from: BRUNO, to: ALBA, subject: 'Quote del solaio', body: 'Buongiorno.', files: [{ name: 'quote.csv', type: 'text/csv', bytes: Buffer.from('trave;24') }] }), { flags: ['\\Seen'] });
      await app.button('Sincronizza posta').click();
      await until('the message is here', async () => (await listed(app, 'subject:solaio')).items.length === 1, { timeout: 90000 });
      await search(app, 'subject:solaio type:csv');
      await until('no row, and it says why', async () => !(await rows(app).count()) && app.button('Risultati parziali').isVisible());
      await details(app);
      await app.page.getByText('Allegati ancora da leggere in 1 messaggio.').first().waitFor();
      await onServer(app).click();
      await app.row('Quote del solaio').first().waitFor({ timeout: 60000 });
      await app.page.keyboard.press('Escape');
    } finally { if (index.progress.enabled) await configure(true); }
    // Read by the index, it answers for the files it does not have too.
    await indexed(app, 'subject:solaio -type:pdf', 'Quote del solaio');
    for (const { id } of (await listed(app, 'subject:solaio')).items) await app.invoke('mail_action', { id, action: 'moveToTrash', value: null });
  })],
  ['Senza server l’indice delle parole arriva in fondo, e la riga di stato non resta su «Indicizzazione»', async (app) => {
    const indexing = app.page.getByRole('status').filter({ hasText: 'Indicizzazione' });
    await until('there is nothing more to index', async () => !(await indexing.count()), { timeout: 90000 });
    const [mine] = (await app.invoke('indexing_status')).filter((one) => one.account === ME);
    assert.ok(mine.percent > 80, `${mine.percent}%, ${mine.indexed_present} of ${mine.total}`);
  }],
  // PU10 and PU11: kept, opened again, corrected, moved and deleted. The menu is Windows': the answer stands for the entry chosen.
  ['«Salva ricerca» la tiene nella barra laterale: si riapre, si rinomina, si sposta e si elimina', searching(async (app) => {
    const box = (name) => app.page.getByRole('dialog', { name });
    const kept = (name) => app.page.getByRole('button', { name: new RegExp(`^${name}`) });
    const stored = async () => (await app.invoke('workspace_snapshot')).saved_searches;
    const save = async (query, name) => {
      await search(app, query);
      await until('its results', async () => !(await app.page.getByText('Sto cercando…').count()));
      await field(app).click();
      await app.button('Salva ricerca', panel(app)).click();
      await box('Salva ricerca').getByLabel(/^Nome/).fill(name);
      await app.button('Salva', box('Salva ricerca')).click();
    };
    const choose = (name, choice) => answering(app, 'show_row_menu', choice, async (asked) => {
      await kept(name).click({ button: 'right' });
      await until('the menu', async () => (await asked()).length === 1);
    });
    await save('Zefiro is:unread', 'Zefiro nuovi');
    await kept('Zefiro nuovi').waitFor();
    await until('one unread message', async () => /1/.test(await kept('Zefiro nuovi').innerText()));
    await save(`Zefiro on:${date(0)}`, ' ZEFIRO NUOVI ');
    await box('Salva ricerca').getByText('Un’altra ricerca salvata ha già questo nome.').waitFor();
    await box('Salva ricerca').getByLabel(/^Nome/).fill('Zefiro di oggi');
    await app.button('Salva', box('Salva ricerca')).click();
    await kept('Zefiro di oggi').waitFor();
    assert.deepEqual((await stored()).map(({ name, query, period }) => [name, query, period]), [['Zefiro nuovi', 'Zefiro is:unread', ''], ['Zefiro di oggi', 'Zefiro', 'today']]);

    await search(app, '');
    await kept('Zefiro nuovi').click();
    await until('the kept words are in the field', async () => (await value(app)) === 'Zefiro is:unread');
    await gives(app, 'primo');
    await kept('Zefiro di oggi').click();
    await until('today is computed', async () => (await value(app)) === `Zefiro on:${date(0)}`);

    await choose('Zefiro di oggi', 'up');
    await until('it went up', async () => (await stored())[0].name === 'Zefiro di oggi');
    await choose('Zefiro nuovi', 'edit');
    const edit = box('Modifica ricerca salvata');
    const name = edit.getByLabel(/^Nome/);
    await name.fill('Nome superato');
    const original = (await stored()).find((one) => one.name === 'Zefiro nuovi');
    await app.invoke('save_search', { search: { ...original, name: 'Zefiro da fuori' } });
    await app.button('Salva', edit).click();
    const reload = app.button('Ricarica', edit);
    await reload.waitFor();
    // Let a refresh supersede Reload while the sidebar still has the old snapshot.
    await reload.evaluate((button) => {
      const real = window.fetch;
      const held = [];
      let armed = false;
      const arm = () => { armed = true; };
      button.addEventListener('click', arm, { capture: true, once: true });
      window.holdSearch = {
        held,
        refresh() {
          for (const key of Object.getOwnPropertyNames(window)) {
            const listeners = Object.getOwnPropertyDescriptor(window, key)?.value?.['app-event'];
            if (!listeners) continue;
            for (const id of Object.getOwnPropertyNames(listeners)) {
              window.__TAURI_INTERNALS__.runCallback(listeners[id].handlerId, { event: 'app-event', id: Number(id), payload: { kind: 'accounts-changed' } });
            }
            return;
          }
          throw new Error('No app-event listener');
        },
        end() {
          button.removeEventListener('click', arm, true);
          window.fetch = real;
          for (const resume of held) resume();
          delete window.holdSearch;
        },
      };
      window.fetch = async (url, options) => {
        if (armed && String(url).endsWith('/workspace_snapshot')) await new Promise((resume) => held.push(resume));
        return real(url, options);
      };
    });
    try {
      await reload.click();
      await until('Reload asks for its own snapshot', () => app.page.evaluate(() => window.holdSearch.held.length > 0));
      await app.page.evaluate(() => window.holdSearch.refresh());
      await until('the sidebar asks too', () => app.page.evaluate(() => window.holdSearch.held.length > 1));
      await app.page.evaluate(() => window.holdSearch.held.shift()());
      await until('Reload uses the new revision', async () => (await name.inputValue()) === 'Zefiro da fuori');
    } finally { await app.page.evaluate(() => window.holdSearch.end()); }
    await name.fill('Zefiro da leggere');
    await app.button('Salva', box('Modifica ricerca salvata')).click();
    await kept('Zefiro da leggere').waitFor();
    for (const name of ['Zefiro da leggere', 'Zefiro di oggi']) {
      await choose(name, 'delete');
      await app.button('Elimina ricerca').click();
      await kept(name).waitFor({ state: 'detached' });
    }
    assert.deepEqual(await stored(), []);
    await all(app);
  })],
  ['Svuotare il campo riporta tutta la posta', async (app) => {
    await app.folder('Posta in arrivo');
    await search(app, 'scrivania');
    await found(app, ['Benvenuta in studio'], ['Contratto firmato']);
    await search(app, '');
    await app.page.keyboard.press('Escape');
    await app.row('Contratto firmato').first().waitFor();
    assert.ok((await rows(app).count()) > 5);
    for (const { id } of (await listed(app, 'Zefiro')).items) await app.invoke('mail_action', { id, action: 'moveToTrash', value: null });
  }],
];
