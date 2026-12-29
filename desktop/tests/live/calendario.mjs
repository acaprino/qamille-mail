// The calendar: consent, reading, creating, changing and deleting, always checked on Google's side.
import { assert, CALENDAR, delay, FRIEND, ME, OTHER, until } from '../support/live-app.mjs';
import { pickDate } from '../support/dates.mjs';
import { offset, REFUSALS } from '../support/fake-google/calendar.mjs';
import { date } from './dati.mjs';

const team = 'squadra@group.calendar.example.invalid';
const EVENTS = '[data-slot="schedule-time-block"], [data-slot="schedule-span-bar"], [data-slot="schedule-event-item"]';
const slot = (app, name) => app.page.locator(`[data-slot="${name}"]`);
const shown = (app, title) => app.page.locator(EVENTS).filter({ hasText: title });
const sheet = (app) => app.page.locator('[data-sheet="event"]');
const title = (app) => sheet(app).getByLabel(/^Titolo/);
const problem = (app) => sheet(app).getByRole('alert');
const google = (app, name, calendar = ME) => app.google.calendars.named(calendar, name);
/** The event with this title as Google holds it, once `test` is true of it. */
const onGoogle = (app, name, test = () => true, calendar = ME) => until(`«${name}» on Google as asked`, () => google(app, name, calendar).find(test));
const gone = (app, name) => until(`«${name}» gone from Google`, () => !google(app, name).length);
const inHere = async (app) => (await app.calendar('list_events', { calendar_id: 'local', from: date(-1), to: date(8), limit: 100 })).items;

// Times: of Rome, `days` from today.
const instant = (days, time) => { const wall = Date.parse(`${date(days)}T${time}:00Z`); return new Date(wall - offset('Europe/Rome', wall) * 60_000).toISOString(); };
const event = (summary, days, from, to, more) => ({ summary, start: { dateTime: instant(days, from), timeZone: 'Europe/Rome' }, end: { dateTime: instant(days, to), timeZone: 'Europe/Rome' }, ...more });
const put = (app, ...of) => app.google.calendars.put(ME, event(...of));
const hour = (event, side = 'start') => event[side].dateTime?.slice(11, 16);
const hours = (event) => [hour(event), hour(event, 'end')];
/** A day as the calendar names it: «martedì 22 dicembre 2026». */
const named = (day, options = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) => new Intl.DateTimeFormat('it-IT', options).format(new Date(`${day}T12:00:00`));
// Month cells can announce the event count after the date.
const monthButton = (day, prefix = '') => new RegExp(`^${prefix}${named(day)}(?:, [0-9]+ (?:evento|eventi))?$`);

async function enter(app) {
  await app.place('Calendario');
  await app.button('Oggi').waitFor();
  // The form that a failed step left open would stop this one too.
  const left = app.button('Scarta modifiche', sheet(app));
  if (await left.isVisible()) { await left.click(); await sheet(app).waitFor({ state: 'hidden' }); }
}
const column = (app, day) => app.page.locator(`[data-slot="schedule-day-column"][data-date="${day}"]`);
const hourOf = (app, day, at) => column(app, day).locator('[data-slot="schedule-hour-slot"]').nth(at).getByRole('button');
async function day(app, days = 0) {
  await enter(app);
  await app.button('Giorno').click();
  await app.page.locator('[data-slot="schedule"][data-view="day"]').waitFor();
  // Sigrid disables Today when the current period is already on screen.
  if (!(await column(app, date(0)).isVisible())) await app.button('Oggi').click();
  await column(app, date(0)).waitFor();
  assert.ok(await app.button('Oggi').isDisabled());
  for (let i = 0; i < days; i++) await app.button('Giorno successivo').click();
  await column(app, date(days)).waitFor();
}
const refresh = (app) => app.button('Sincronizza i calendari visibili').click();
async function openEvent(app, name) {
  const found = shown(app, name).first();
  await found.waitFor();
  const trigger = found.locator('[data-slot="schedule-time-block-trigger"]');
  await ((await trigger.count()) ? trigger : found).click();
  await sheet(app).waitFor();
}
async function fresh(app, { title: name, from, to, calendar }) {
  await app.button('Nuovo evento').click();
  await title(app).fill(name);
  if (calendar) await app.choose('Calendario', calendar, sheet(app));
  if (from) { await sheet(app).getByLabel('Ora di inizio').fill(from); await sheet(app).getByLabel('Ora di fine').fill(to); }
}
/** The sheet is closed and the calendar answers again: a press before that does nothing. */
async function done(app, notice) {
  await sheet(app).waitFor({ state: 'hidden' });
  await app.page.getByText(notice, { exact: true }).first().waitFor();
  await app.page.getByRole('button', { name: 'Nuovo evento', exact: true, disabled: false }).waitFor();
}
async function save(app) { await app.button('Salva', sheet(app)).click(); await done(app, 'Evento salvato'); }
/** «Salva» is refused with `words`. Two refusals can have the same: the one already read is marked, and the next is another alert. */
async function refused(app, words) {
  await problem(app).evaluateAll((alerts) => alerts.forEach((one) => one.setAttribute('data-read', '')));
  await app.button('Salva', sheet(app)).click();
  await sheet(app).locator('[role="alert"]:not([data-read])').filter({ hasText: words }).waitFor();
}
const scope = (app, option) => app.choose('Applica a', option, sheet(app));
const confirmed = async (app) => { await app.button('Elimina', sheet(app)).click(); await slot(app, 'confirm-dialog-action').click(); };
async function remove(app) { await confirmed(app); await done(app, 'Evento eliminato'); }

/** The errors stay on the screen until they are closed, over what the next step presses. */
async function quiet(app) {
  const close = app.button(/^Chiudi la notifica/).first();
  for (let i = 0; i < 5 && await close.isVisible(); i++) await close.click({ timeout: 1000 }).catch(() => {});
}
/** Runs a step, then takes away the events it made. */
const tidy = (run) => async (app) => {
  const { calendars } = app.google;
  const known = new Set([ME, team].flatMap((id) => [...calendars.events.get(id).keys()]));
  const here = new Set((await inHere(app)).map((e) => e.id));
  await quiet(app);
  try { await run(app); await quiet(app); } finally {
    for (const id of [ME, team]) for (const made of [...calendars.events.get(id).values()]) if (!known.has(made.id) && made.status !== 'cancelled') calendars.save(id, { ...made, status: 'cancelled' });
    for (const made of await inHere(app)) if (!here.has(made.id)) await app.calendar('delete_event', { calendar_id: 'local', id: made.id, expected_revision: made.revision });
  }
};
/** Google Calendar passes through `change` while `run` lasts; the mail and the rest go on as before. */
async function through(app, change, run) {
  const { google } = app;
  const { answer } = google;
  google.answer = (request, ...rest) => {
    const go = () => answer.call(google, request, ...rest);
    return request.url.startsWith('/calendar/') ? change(request, go) : go();
  };
  try { await run(); } finally { delete google.answer; }
}

const unreachable = (request) => request.socket.destroy();

export default [
  ['«Copia il link di Google» copia la pagina, «Collegamento…» smette di aspettarla', async (app) => {
    await enter(app);
    const connect = app.button(/^Collega Google Calendar/, app.sidebar).first();
    await connect.click();
    const page = await until('the program waits on Google’s page', () => app.invoke('google_sign_in_page'));
    await app.button(/^Copia il link di Google/, app.sidebar).click();
    await until('the page is in the clipboard', async () => (await app.clipboard()) === page);
    await app.button(/^Collegamento…/, app.sidebar).click();
    await until('nothing waits any more', async () => !(await app.invoke('google_sign_in_page')));
    await connect.waitFor();
  }],
  ['«Collega Google Calendar», e «Riprova» se Google poi non risponde, mostrano calendari ed eventi', async (app) => {
    await enter(app);
    await app.button(/^Collega Google Calendar/, app.sidebar).first().click();
    const again = app.button(/^Riprova/, app.sidebar);
    await through(app, unreachable, async () => {
      const page = await app.approve(ME, CALENDAR);
      assert.match(page.searchParams.get('scope'), /calendar\.events/);
      await again.waitFor();
    });
    await again.click();
    for (const name of [/^Calendario principale/, /^Squadra/, /^Festivi/]) await app.button(name, app.sidebar).waitFor();
    await day(app);
    for (const name of ['Visita dal notaio', 'Trasferta', 'Riunione settimanale', 'Allineamento squadra', 'Festa patronale', 'Pranzo con Bruno']) await shown(app, name).first().waitFor();
    // From here on every calendar has its sync token.
    const from = app.google.requests.length;
    await refresh(app);
    await until('the three calendars are synced', () => app.google.requests.slice(from).filter((r) => r.status === 200 && r.path.endsWith('/events') && !r.query.has('timeMin')).length >= 3);
  }],
  ['«Apri impostazioni account» porta agli account, per la casella con la password', async (app) => {
    if ((await app.invoke('workspace_snapshot')).accounts.length < 2) await app.invoke('connect_password', { name: 'Studio', email: OTHER, password: 'abcdefghijklmnop' });
    await enter(app);
    await app.button(/^Apri impostazioni account/, app.sidebar).click();
    await app.page.getByRole('list', { name: 'Account configurati' }).getByText(OTHER).first().waitFor();
  }],
  ['La tavolozza dei comandi porta al «Calendario»', async (app) => {
    await app.page.keyboard.press('Control+Shift+K');
    await app.page.getByRole('combobox', { name: 'Palette comandi' }).fill('Calendario');
    await app.page.getByRole('option', { name: /^Calendario/ }).first().click();
    await slot(app, 'schedule').waitFor();
  }],
  ['Mese, Settimana, Giorno, avanti, indietro e Oggi', async (app) => {
    await day(app);
    for (const [view, id, span] of [['Mese', 'month', (days) => days >= 28], ['Settimana', 'week', (days) => days === 7], ['Giorno', 'day', (days) => days === 1]]) {
      const from = app.google.requests.length;
      await app.button(view).click();
      await app.page.locator(`[data-slot="schedule"][data-view="${id}"]`).waitFor();
      await until(`${view} reads all its days from Google`, () => app.google.requests.slice(from).some(({ query }) => span(Math.round((Date.parse(query.get('timeMax')) - Date.parse(query.get('timeMin'))) / 86_400_000))));
    }
    await app.button('Giorno successivo').click();
    await shown(app, 'Visita dal notaio').waitFor({ state: 'hidden' });
    await shown(app, 'Riunione settimanale').waitFor();
    assert.ok(await app.button('Oggi').isEnabled());
    await app.button('Oggi').click();
    await shown(app, 'Visita dal notaio').waitFor();
    await app.button('Giorno precedente').click();
    await shown(app, 'Visita dal notaio').waitFor({ state: 'hidden' });
  }],
  ['Il numero di un giorno lo apre e «+N altri» mostra tutti i suoi eventi', async (app) => {
    await day(app);
    await app.button('Mese').click();
    await slot(app, 'schedule-more-trigger').first().click();
    await slot(app, 'popover-content').locator(EVENTS).filter({ hasText: 'Visita dal notaio' }).click();
    await until('that event is open', async () => (await title(app).inputValue()) === 'Visita dal notaio');
    await app.button('Annulla', sheet(app)).click();
    const other = `${date(0).slice(0, 8)}${date(0).endsWith('15') ? '16' : '15'}`;
    await app.button(monthButton(other)).click();
    await app.page.locator('[data-slot="schedule"][data-view="day"]').waitFor();
    await column(app, other).waitFor();
    // In the week the number chooses the day that «Giorno» then shows.
    await app.button('Settimana').click();
    const header = app.page.locator(`[data-slot="schedule-day-header"]:not([data-date="${other}"])`).first();
    const chosen = await header.getAttribute('data-date');
    await header.getByRole('button').click();
    await app.button('Giorno').click();
    await column(app, chosen).waitFor();
  }],
  ['«Squadra», il calendario di questo computer e «Tutti i calendari» si nascondono e tornano', async (app) => {
    await app.calendar('create_event', { calendar_id: 'local', idempotency_key: 'nascosto', title: 'Spesa di casa', start: instant(0, '20:00'), end: instant(0, '20:30') });
    await day(app);
    const hidden = () => app.page.evaluate(() => JSON.parse(localStorage.getItem('qamille:calendar-view')).hidden.length);
    for (const [name, one] of [[/^Squadra/, 'Allineamento squadra'], [/^Qamille/, 'Spesa di casa']]) {
      const row = app.button(name, app.sidebar);
      await shown(app, one).first().waitFor();
      await row.click();
      await shown(app, one).waitFor({ state: 'hidden' });
      await until('the choice is kept', async () => (await hidden()) === 1 && (await row.getAttribute('aria-pressed')) === 'false');
      await row.click();
      await shown(app, one).first().waitFor();
    }
    const all = app.button('Tutti i calendari', app.sidebar);
    await all.click();
    await until('an empty calendar', async () => !(await app.page.locator(EVENTS).count()) && (await hidden()) >= 4);
    await all.click();
    for (const one of ['Allineamento squadra', 'Spesa di casa', 'Visita dal notaio']) await shown(app, one).first().waitFor();
    assert.equal(await hidden(), 0);
  }],
  ['Un evento nuovo con invitati e Meet arriva su Google', async (app) => {
    await day(app);
    await fresh(app, { title: 'Riunione però nuova', from: '15:30', to: '16:15' });
    await sheet(app).getByLabel('Luogo').fill('Sala grande');
    await sheet(app).getByLabel(/^Invitati/).fill(`${FRIEND}; carla.blu@example.invalid`);
    await sheet(app).getByText('Aggiungi videochiamata Google Meet').click();
    await sheet(app).getByLabel('Note', { exact: true }).fill('Portare il contratto');
    await save(app);
    const made = await onGoogle(app, 'Riunione però nuova');
    assert.equal(made.start.dateTime.slice(0, 10), date(0));
    assert.deepEqual(hours(made), ['15:30', '16:15']);
    assert.equal(made.location, 'Sala grande');
    assert.equal(made.description, 'Portare il contratto');
    assert.deepEqual(made.attendees.map((a) => a.email), [FRIEND, 'carla.blu@example.invalid']);
    assert.ok(made.hangoutLink);
    assert.deepEqual(app.google.calendars.notified.at(-1).to, [FRIEND, 'carla.blu@example.invalid']);
    await openEvent(app, 'Riunione però nuova');
    for (const name of ['Partecipa', 'Partecipa e registra']) await app.button(name, sheet(app)).waitFor();
  }],
  ['Un’ora libera, il più di «Tutto il giorno» e un giorno del mese aprono un evento lì', async (app) => {
    for (const [view, days, place, wanted] of [
      ['Settimana', 3, (on) => hourOf(app, on, 16), ['16:00', '17:00']],
      ['Giorno', 4, (on) => app.page.locator(`[data-slot="schedule-all-day-cell"][data-date="${on}"]`).getByRole('button'), undefined],
      ['Mese', 5, (on) => app.button(monthButton(on, 'Aggiungi un evento: ')), ['09:00', '10:00']],
      ['Mese', 6, (on) => app.page.locator(`[data-slot="schedule-month-day"][data-date="${on}"]`), ['09:00', '10:00']],
    ]) {
      const [on, name] = [date(days), `Preso dalla griglia ${days}`];
      await day(app, days);
      await app.button(view).click();
      // Low in the cell of the month, under its events.
      await place(on).click(days === 6 ? { position: { x: 20, y: 90 } } : {});
      await title(app).fill(name);
      await save(app);
      const made = await onGoogle(app, name);
      if (wanted) assert.deepEqual([made.start.dateTime.slice(0, 10), ...hours(made)], [on, ...wanted]);
      else assert.deepEqual([made.start.date, made.end.date], [on, date(days + 1)]);
    }
  }],
  ['«Data di inizio» sposta il giorno e Invio salva', async (app) => {
    await day(app, 1);
    await fresh(app, { title: 'Con Invio', from: '15:00', to: '15:45' });
    await pickDate(app.page, sheet(app).getByLabel('Data di inizio'), date(2));
    await title(app).press('Enter');
    await done(app, 'Evento salvato');
    const made = await onGoogle(app, 'Con Invio');
    assert.deepEqual([made.start.dateTime.slice(0, 10), made.end.dateTime.slice(0, 10), ...hours(made)], [date(2), date(2), '15:00', '15:45']);
  }],
  ['Cambiare titolo e ora non tocca le risposte degli invitati', async (app) => {
    put(app, 'Pranzo da spostare', 1, '12:30', '13:30', { attendees: [{ email: ME, self: true, responseStatus: 'accepted' }, { email: FRIEND, responseStatus: 'accepted' }] });
    await day(app, 1);
    await openEvent(app, 'Pranzo da spostare');
    await title(app).fill('Pranzo spostato');
    await sheet(app).getByLabel('Ora di inizio').fill('13:00');
    await save(app);
    const changed = await onGoogle(app, 'Pranzo spostato');
    assert.deepEqual(hours(changed), ['13:00', '14:00']);
    assert.deepEqual(changed.attendees.map((a) => a.responseStatus), ['accepted', 'accepted']);
    await shown(app, 'Pranzo spostato').first().waitFor();
  }],
  ['Da un’ora precisa a «Tutto il giorno» e ritorno', async (app) => {
    await day(app, 1);
    await fresh(app, { title: 'Cambio di durata', from: '17:00', to: '18:00' });
    const allDay = sheet(app).getByText('Tutto il giorno', { exact: true });
    await allDay.click();
    await sheet(app).getByLabel('Ora di inizio').waitFor({ state: 'hidden' });
    await allDay.click();
    await save(app);
    assert.deepEqual(hours(await onGoogle(app, 'Cambio di durata')), ['17:00', '18:00'], 'ticked by mistake, the times come back');
    await openEvent(app, 'Cambio di durata');
    await allDay.click();
    await save(app);
    await onGoogle(app, 'Cambio di durata', (e) => e.start.date === date(1) && e.end.date === date(2));
    await openEvent(app, 'Cambio di durata');
    await allDay.click();
    await save(app);
    await onGoogle(app, 'Cambio di durata', (e) => e.start.dateTime && !e.start.date);
  }],
  ['Un evento di più giorni ha la «Data di fine» giusta', async (app) => {
    await day(app);
    await fresh(app, { title: 'Fiera' });
    await sheet(app).getByText('Tutto il giorno', { exact: true }).click();
    await pickDate(app.page, sheet(app).getByLabel('Data di fine'), date(2));
    await save(app);
    const made = await onGoogle(app, 'Fiera');
    assert.deepEqual([made.start.date, made.end.date], [date(0), date(3)]);
  }],
  ['«Avvisa» decide chi riceve la posta di Google; «Elimina» chiede, e «Annulla» non elimina', async (app) => {
    const { notified } = app.google.calendars;
    const mailed = () => notified.filter((n) => /^Avviso/.test(n.title)).map((n) => [n.method, n.sendUpdates]);
    await day(app, 1);
    await fresh(app, { title: 'Avviso ai soli esterni', from: '15:00', to: '16:00' });
    await sheet(app).getByLabel(/^Invitati/).fill(FRIEND);
    await app.choose('Avvisa', 'Solo invitati esterni', sheet(app));
    await save(app);
    await onGoogle(app, 'Avviso ai soli esterni');
    assert.deepEqual(mailed(), [['POST', 'externalOnly']]);
    await openEvent(app, 'Avviso ai soli esterni');
    await title(app).fill('Avviso a nessuno');
    await app.choose('Avvisa', 'Nessuno', sheet(app));
    await save(app);
    await onGoogle(app, 'Avviso a nessuno');
    assert.equal(mailed().length, 1);
    await openEvent(app, 'Avviso a nessuno');
    await title(app).fill('Avviso a tutti');
    await save(app);
    await onGoogle(app, 'Avviso a tutti');
    assert.deepEqual(mailed().slice(1), [['PATCH', 'all']]);
    await openEvent(app, 'Avviso a tutti');
    await app.choose('Avvisa', 'Nessuno', sheet(app));
    await app.button('Elimina', sheet(app)).click();
    const question = app.page.getByRole('dialog', { name: /^Eliminare «Avviso a tutti»/ });
    await app.button('Annulla', question).click();
    await question.waitFor({ state: 'hidden' });
    assert.equal(google(app, 'Avviso a tutti').length, 1);
    await remove(app);
    await gone(app, 'Avviso a tutti');
    await shown(app, 'Avviso a tutti').waitFor({ state: 'hidden' });
    assert.equal(mailed().length, 2);
  }],
  ['Un evento che si ripete: uno solo, i successivi, tutta la serie', async (app) => {
    await day(app);
    await fresh(app, { title: 'Ginnastica', from: '07:00', to: '07:30' });
    await app.choose('Ripeti', 'Ogni giorno', sheet(app));
    await save(app);
    const master = await onGoogle(app, 'Ginnastica');
    assert.deepEqual(master.recurrence, ['RRULE:FREQ=DAILY']);
    const next = () => app.button('Giorno successivo').click();
    await next();
    await openEvent(app, 'Ginnastica');
    await title(app).fill('Ginnastica al parco');
    await save(app);
    await onGoogle(app, 'Ginnastica al parco', (e) => e.recurringEventId === master.id);
    await next();
    await openEvent(app, 'Ginnastica');
    await scope(app, 'Questo e i successivi');
    await remove(app);
    await onGoogle(app, 'Ginnastica', (e) => e.id === master.id && /UNTIL=/.test(e.recurrence[0]));
    await shown(app, 'Ginnastica').waitFor({ state: 'hidden' });
    await day(app);
    await openEvent(app, 'Ginnastica');
    await scope(app, 'Tutta la serie');
    await remove(app);
    await gone(app, 'Ginnastica');
  }],
  ['Cambiare «Questo e i successivi» e «Tutta la serie», anche quando si ripete', async (app) => {
    const master = put(app, 'Corso', 0, '07:00', '07:30', { recurrence: ['RRULE:FREQ=DAILY'] });
    await day(app, 2);
    await openEvent(app, 'Corso');
    await scope(app, 'Questo e i successivi');
    await title(app).fill('Corso avanzato');
    await save(app);
    const later = await onGoogle(app, 'Corso avanzato', (e) => e.recurrence);
    assert.equal(later.start.dateTime.slice(0, 10), date(2));
    await onGoogle(app, 'Corso', (e) => e.id === master.id && /UNTIL=/.test(e.recurrence[0]));
    await day(app, 1);
    await openEvent(app, 'Corso');
    await scope(app, 'Tutta la serie');
    await app.choose('Ripeti', 'Ogni settimana', sheet(app));
    await title(app).fill('Corso base');
    await save(app);
    const weekly = await onGoogle(app, 'Corso base', (e) => e.id === master.id);
    assert.match(weekly.recurrence[0], /FREQ=WEEKLY/);
    assert.deepEqual([weekly.start.dateTime.slice(0, 10), ...hours(weekly)], [date(0), '07:00', '07:30']);
  }],
  ['Un evento nel calendario «Squadra», anche se è nascosto', async (app) => {
    await day(app);
    const row = app.button(/^Squadra/, app.sidebar);
    await row.click();
    await shown(app, 'Allineamento squadra').waitFor({ state: 'hidden' });
    await fresh(app, { title: 'Nel calendario di squadra', from: '18:00', to: '18:30', calendar: /^Squadra/ });
    await save(app);
    await onGoogle(app, 'Nel calendario di squadra', undefined, team);
    await shown(app, 'Nel calendario di squadra').first().waitFor();
    await until('the calendar is shown again', async () => (await row.getAttribute('aria-pressed')) === 'true');
  }],
  ['Un evento su questo computer: «Meeting», e l’avviso che nessun invito parte', async (app) => {
    const stored = (test) => until('the event is stored here', async () => (await inHere(app)).find((e) => e.summary === 'Solo qui' && test(e)));
    await day(app, 1);
    await fresh(app, { title: 'Solo qui', from: '19:00', to: '19:30', calendar: /questo computer/ });
    await app.field('Meeting', sheet(app)).fill('https://meet.jit.si/prova');
    await sheet(app).getByLabel(/^Invitati/).fill(FRIEND);
    await sheet(app).getByText('Nessuno riceverà un invito').waitFor();
    await save(app);
    const made = await stored((e) => e.hangoutLink === 'https://meet.jit.si/prova');
    assert.deepEqual(made.attendees.map((a) => a.email), [FRIEND]);
    assert.equal(google(app, 'Solo qui').length, 0);
    await openEvent(app, 'Solo qui');
    for (const name of ['Partecipa', 'Partecipa e registra']) await app.button(name, sheet(app)).waitFor();
    await app.field('Meeting', sheet(app)).fill('');
    await save(app);
    await stored((e) => !e.hangoutLink);
    await openEvent(app, 'Solo qui');
    assert.equal(await app.button('Partecipa', sheet(app)).count(), 0);
    await remove(app);
    await until('no longer here', async () => !(await inHere(app)).some((e) => e.summary === 'Solo qui'));
  }],
  ['Un calendario in sola lettura non si modifica, e si chiude con «Chiudi»', async (app) => {
    await day(app);
    for (const part of ['sheet-footer', 'sheet-header']) {
      await openEvent(app, 'Festa patronale');
      await sheet(app).getByText('Questo calendario è in sola lettura.').waitFor();
      assert.equal(await app.button(/^(Salva|Elimina)$/, sheet(app)).count(), 0);
      await app.button('Chiudi', sheet(app).locator(`[data-slot="${part}"]`)).click();
      await sheet(app).waitFor({ state: 'hidden' });
    }
  }],
  ['«Annulla», Esc e un clic fuori chiudono; con una modifica il clic fuori chiede di salvare', async (app) => {
    put(app, 'Da guardare', 1, '15:00', '16:00');
    await day(app, 1);
    const outside = () => slot(app, 'schedule-title').click();
    for (const close of [() => app.button('Annulla', sheet(app)).click(), () => app.page.keyboard.press('Escape'), outside]) {
      await openEvent(app, 'Da guardare');
      await close();
      await sheet(app).waitFor({ state: 'hidden' });
    }
    await openEvent(app, 'Da guardare');
    await title(app).fill('Da non salvare');
    await outside();
    await problem(app).filter({ hasText: 'Salva o annulla prima le modifiche all’evento aperto.' }).waitFor();
    assert.equal(await title(app).inputValue(), 'Da non salvare');
    await app.button('Scarta modifiche', sheet(app)).click();
    await sheet(app).waitFor({ state: 'hidden' });
    await openEvent(app, 'Da guardare');
    assert.equal(await title(app).inputValue(), 'Da guardare');
    assert.equal(google(app, 'Da non salvare').length, 0);
  }],
  ['Una bozza chiusa si riprende dal pulsante, dal suo posto nella griglia e da un’altra ora', async (app) => {
    await day(app, 2);
    await fresh(app, { title: 'Da finire', from: '13:00', to: '13:30' });
    for (const [close, resume] of [
      [() => app.button('Chiudi', sheet(app)).first().click(), () => app.button('Riprendi la bozza').click()],
      [() => app.page.keyboard.press('Escape'), () => openEvent(app, 'Da finire')],
      [() => app.page.keyboard.press('Escape'), () => hourOf(app, date(2), 15).click()],
    ]) {
      await close();
      await sheet(app).waitFor({ state: 'hidden' });
      await resume();
      await sheet(app).waitFor();
      assert.equal(await title(app).inputValue(), 'Da finire');
    }
    await save(app);
    await onGoogle(app, 'Da finire');
    assert.deepEqual(google(app, 'Da finire').map(hours), [['15:00', '16:00']]);
  }],
  ['Chiudere Qamille con una bozza di evento la mostra e non la perde', async (app) => {
    await day(app, 1);
    await fresh(app, { title: 'Da non perdere' });
    await app.button('Chiudi', sheet(app)).first().click();
    await app.place('Posta');
    await sheet(app).waitFor({ state: 'hidden' });
    await app.page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }));
    await problem(app).filter({ hasText: 'Salva o annulla prima' }).waitFor();
    assert.equal(await title(app).inputValue(), 'Da non perdere');
    assert.equal(app.session.child.exitCode, null);
    await app.button('Scarta modifiche', sheet(app)).click();
    await app.button('Nuovo evento').waitFor();
  }],
  ['Un evento rifiutato si corregge e si salva, e gli errori sono in italiano', async (app) => {
    await day(app, 1);
    await fresh(app, { title: '   ', from: '15:00', to: '16:00' });
    const byGoogle = () => app.google.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/events') && r.status === 400).length;
    const before = byGoogle();
    await refused(app, 'Scrivi un titolo per l’evento.');
    await title(app).fill('Al secondo tentativo');
    await sheet(app).getByLabel(/^Invitati/).fill('bruno');
    await refused(app, 'L’indirizzo di un invitato non è valido.');
    assert.equal(byGoogle(), before);
    // Enough for the check of the program, not for Google.
    await sheet(app).getByLabel(/^Invitati/).fill('bruno@');
    await refused(app, 'L’indirizzo di un invitato non è valido.');
    assert.equal(byGoogle(), before + 1);
    await sheet(app).getByLabel(/^Invitati/).fill(FRIEND);
    await save(app);
    await onGoogle(app, 'Al secondo tentativo');
    assert.deepEqual(google(app, 'Al secondo tentativo').map((e) => e.attendees.map((a) => a.email)), [[FRIEND]]);
    // Refused once the panel is closed: it comes back with what was written.
    await through(app, (request, go) => setTimeout(go, request.method === 'POST' ? 1000 : 0), async () => {
      await fresh(app, { title: 'Rifiutato in ritardo', from: '17:00', to: '18:00' });
      await sheet(app).getByLabel(/^Invitati/).fill('bruno@');
      await app.button('Salva', sheet(app)).click();
      await sheet(app).waitFor({ state: 'hidden' });
      await problem(app).filter({ hasText: 'L’indirizzo di un invitato non è valido.' }).waitFor();
      assert.equal(await title(app).inputValue(), 'Rifiutato in ritardo');
      await app.button('Scarta modifiche', sheet(app)).click();
      await until('it leaves the calendar', async () => !(await shown(app, 'Rifiutato in ritardo').count()));
    });
  }],
  ['Quando Google non lascia salvare un evento lo dice Qamille, non le parole di Google', async (app) => {
    const { calendars } = app.google;
    await day(app, 1);
    await fresh(app, { title: 'Al quinto tentativo', from: '15:00', to: '16:00' });
    try {
      for (const [error, words] of [
        ['access', 'Questo account non ha il permesso'],
        ['quota', 'Google Calendar limita le richieste'],
        ['tooMany', 'Google Calendar limita le richieste'],
        ['unavailable', 'Google Calendar non risponde ora'],
      ]) {
        calendars.fail({ method: 'POST', error });
        await refused(app, words);
        assert.equal(await app.page.getByText(REFUSALS[error][2]).count(), 0, 'Google’s own words are not shown');
      }
    } finally { calendars.failures.length = 0; }
    await save(app);
    await onGoogle(app, 'Al quinto tentativo');
  }],
  ['Un evento cambiato altrove si può ancora salvare ed eliminare', async (app) => {
    const { calendars } = app.google;
    const elsewhere = (name, change) => calendars.save(ME, { ...google(app, name)[0], ...change });
    put(app, 'Sopralluogo', 2, '13:00', '14:00');
    await day(app, 2);
    await openEvent(app, 'Sopralluogo');
    elsewhere('Sopralluogo', { location: 'Cantiere nuovo' });
    await title(app).fill('Sopralluogo finale');
    await app.button('Salva', sheet(app)).click();
    await problem(app).filter({ hasText: 'cambiato altrove nel frattempo' }).waitFor();
    await save(app);
    assert.equal((await onGoogle(app, 'Sopralluogo finale')).location, 'Cantiere nuovo');
    await openEvent(app, 'Sopralluogo finale');
    elsewhere('Sopralluogo finale', { location: 'Cantiere vecchio' });
    await confirmed(app);
    await problem(app).filter({ hasText: 'cambiato altrove nel frattempo' }).waitFor();
    assert.equal(google(app, 'Sopralluogo finale').length, 1);
    await remove(app);
    await gone(app, 'Sopralluogo finale');
  }],
  ['Una notifica galleggia davanti alla scheda dell’evento, sopra i suoi pulsanti, e non sposta nulla', async (app) => {
    await day(app);
    await fresh(app, { title: 'Sotto la notifica' });
    const places = () => Promise.all([app.button('Salva', sheet(app)), title(app)].map((one) => one.boundingBox()));
    await delay(1000); // the sheet has finished sliding in
    const before = await places();
    await through(app, unreachable, async () => {
      // As with Enter on it: a press of the mouse outside the sheet would close it.
      await app.button('Sincronizza i calendari visibili').evaluate((button) => button.click());
      const notice = app.page.locator('[data-toast-id]').first();
      await notice.waitFor();
      await delay(1000);
      assert.deepEqual(await places(), before);
      const { y, height } = await notice.boundingBox();
      assert.ok(y + height <= before[0].y, 'the notice covers «Salva»');
      assert.ok(await notice.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      }), 'the notice is not in front');
    });
    await app.button('Scarta modifiche', sheet(app)).click();
    await sheet(app).waitFor({ state: 'hidden' });
  }],
  ['Dopo «Salva» ed «Elimina» il calendario risponde subito, anche se Google è lento', async (app) => {
    const next = async () => {
      await sheet(app).waitFor({ state: 'hidden' });
      await app.button('Nuovo evento').click({ timeout: 2000 });
      await sheet(app).waitFor({ timeout: 1000 });
      await app.page.keyboard.press('Escape');
      await sheet(app).waitFor({ state: 'hidden' });
    };
    await day(app, 1);
    await through(app, (request, go) => setTimeout(go, 4000), async () => {
      await fresh(app, { title: 'Senza aspettare', from: '15:00', to: '16:00' });
      await app.button('Salva', sheet(app)).click();
      await shown(app, 'Senza aspettare').first().waitFor({ timeout: 1000 });
      await next();
      assert.equal(google(app, 'Senza aspettare').length, 0, 'Google was not slow: nothing is tested');
      // Pressed while it is still on its way: it opens once Google has it, to be changed as any other.
      await openEvent(app, 'Senza aspettare');
      assert.equal(google(app, 'Senza aspettare').length, 1);
      await confirmed(app);
      await until('it leaves the calendar', async () => !(await shown(app, 'Senza aspettare').count()), { timeout: 1000 });
      await next();
      await gone(app, 'Senza aspettare');
    });
  }],
  ['Trascinare un evento lo sposta, trascinarne il bordo lo allunga, anche su Google', async (app) => {
    put(app, 'Da spostare', 4, '08:00', '09:00');
    put(app, 'Da stendere', 4, '09:30', '10:30');
    put(app, 'Da allungare', 4, '13:00', '14:00');
    put(app, 'Da allungare coi tasti', 4, '16:00', '17:00');
    await day(app, 4);
    const block = (name) => shown(app, name).first().locator('[data-slot="schedule-time-block-trigger"]');
    const edge = (name) => app.page.getByRole('separator', { name: `Cambia la durata di ${name}`, exact: true });
    const saved = () => done(app, 'Evento salvato');
    await block('Da spostare').dragTo(hourOf(app, date(4), 12), { targetPosition: { x: 30, y: 4 } });
    const moved = await onGoogle(app, 'Da spostare', (e) => hour(e) !== '08:00');
    assert.deepEqual(hours(moved), ['12:00', '13:00']);
    await saved();
    await block('Da stendere').dragTo(app.page.locator(`[data-slot="schedule-all-day-cell"][data-date="${date(4)}"]`));
    await onGoogle(app, 'Da stendere', (e) => e.start.date === date(4) && e.end.date === date(5));
    await saved();
    // The band of the whole day grows and moves the hours: the edge is measured where it stays, with no notice over it.
    await slot(app, 'schedule-span-bar').filter({ hasText: 'Da stendere' }).waitFor();
    await quiet(app);
    await edge('Da allungare').scrollIntoViewIfNeeded();
    const { x, y, width, height } = await edge('Da allungare').boundingBox();
    await app.page.mouse.move(x + width / 2, y + height / 2);
    await app.page.mouse.down();
    await app.page.mouse.move(x + width / 2, y + height / 2 + 56, { steps: 5 }); // An hour is 56 px tall.
    await app.page.mouse.up();
    assert.deepEqual(hours(await onGoogle(app, 'Da allungare', (e) => hour(e, 'end') !== '14:00')), ['13:00', '15:00']);
    await saved();
    await edge('Da allungare coi tasti').press('ArrowDown');
    assert.deepEqual(hours(await onGoogle(app, 'Da allungare coi tasti', (e) => hour(e, 'end') !== '17:00')), ['16:00', '17:30']);
  }],
  ['Un invito si legge soltanto, e si risponde con Sì, Forse e No', async (app) => {
    const guests = [{ email: FRIEND, organizer: true, responseStatus: 'accepted' }, { email: ME, self: true, responseStatus: 'needsAction' }];
    app.google.calendars.put(ME, event('Invito di Bruno', 2, '13:00', '13:30', { attendees: guests }), FRIEND);
    await day(app, 2);
    // Half an hour has no room for the word in a week or a month: its mark is seen, and the word is still in the text.
    const says = (word) => shown(app, 'Invito di Bruno').filter({ hasText: word }).locator('[data-slot="schedule-event-response"]').waitFor();
    for (const [view, id] of [['Mese', 'month'], ['Settimana', 'week'], ['Giorno', 'day']]) {
      await app.button(view).click();
      await app.page.locator(`[data-slot="schedule"][data-view="${id}"]`).waitFor();
      await says('Da confermare');
    }
    await openEvent(app, 'Invito di Bruno');
    await sheet(app).getByText(`Organizzato da ${FRIEND}`).waitFor();
    assert.ok(await title(app).isDisabled(), 'the title belongs to the organiser');
    assert.equal(await app.button('Salva', sheet(app)).count(), 0);
    for (const [name, answer, word] of [['Sì', 'accepted'], ['Forse', 'tentative', 'Forse'], ['No', 'declined', 'Rifiutato']]) {
      const choice = app.button(name, sheet(app).getByRole('group', { name: 'Risposta all’invito' }));
      await choice.click();
      const answered = await onGoogle(app, 'Invito di Bruno', (e) => e.attendees[1].responseStatus === answer);
      assert.equal(answered.attendees[0].responseStatus, 'accepted');
      await until(`«${name}» is the answer shown`, async () => (await choice.getAttribute('aria-pressed')) === 'true');
      if (word) await says(word);
    }
  }],
  ['Una riunione di Teams ha «Partecipa», e le note scritte sul sito si leggono senza codice', async (app) => {
    const notes = '<b>Portare</b> il contratto<br>e la penna';
    put(app, 'Chiamata su Teams', 2, '15:00', '16:00', { description: notes, conferenceData: { conferenceId: 'prova', entryPoints: [{ entryPointType: 'video', uri: 'https://teams.microsoft.com/l/meetup-join/prova' }] } });
    await day(app, 2);
    await openEvent(app, 'Chiamata su Teams');
    for (const name of ['Partecipa', 'Partecipa e registra']) await app.button(name, sheet(app)).waitFor();
    assert.equal(await sheet(app).getByText('Aggiungi videochiamata Google Meet').count(), 0);
    const read = await sheet(app).getByLabel('Note', { exact: true }).inputValue();
    assert.match(read, /Portare il contratto\s+e la penna/);
    await title(app).fill('Chiamata col cliente');
    await save(app);
    assert.equal((await onGoogle(app, 'Chiamata col cliente')).description, notes);
  }],
  ['Ciò che cambia su Google Calendar arriva con «Sincronizza»', async (app) => {
    const before = put(app, 'Prima di cambiare', 0, '16:00', '17:00');
    await day(app);
    await shown(app, 'Prima di cambiare').first().waitFor();
    app.google.calendars.save(ME, { ...before, summary: 'Dopo il cambio' });
    const from = app.google.requests.length;
    await refresh(app);
    await until('the change came with the sync token', () => app.google.requests.slice(from).some((r) => r.status === 200 && r.path.endsWith('/events') && r.query.has('syncToken')));
    await shown(app, 'Dopo il cambio').first().waitFor();
    await shown(app, 'Prima di cambiare').waitFor({ state: 'hidden' });
  }],
  ['Ciò che cambia su Google arriva anche senza premere nulla', async (app) => {
    await day(app);
    // The readings that entering starts must be over: the new event may come only from a later one.
    await until('the calendar is quiet', async () => {
      const { length } = app.google.requests;
      await delay(1500);
      return app.google.requests.length === length;
    });
    put(app, 'Aggiunto dal telefono', 0, '16:00', '17:00');
    await shown(app, 'Aggiunto dal telefono').first().waitFor({ timeout: 100_000 });
  }],
  ['Un token scaduto non perde eventi', async (app) => {
    await day(app);
    app.google.calendars.expiredTokens = true;
    put(app, 'Dopo la scadenza', 0, '19:30', '20:00');
    const from = app.google.requests.length;
    const asked = (test) => app.google.requests.slice(from).some((r) => r.path.endsWith('/events') && test(r));
    try {
      await refresh(app);
      await until('Google refuses the old token', () => asked((r) => r.status === 410));
      await until('a full sync follows', () => asked((r) => r.status === 200 && !r.query.has('syncToken') && !r.query.has('timeMin')));
      await shown(app, 'Dopo la scadenza').first().waitFor();
    } finally { app.google.calendars.expiredTokens = false; }
  }],
  ['Senza Google si vedono gli appuntamenti dell’ultima lettura, e la pagina lo dice', async (app) => {
    put(app, 'Per domani', 1, '15:00', '16:00');
    await day(app, 1);
    await shown(app, 'Per domani').first().waitFor();
    const old = app.page.getByRole('alert').filter({ hasText: 'Google Calendar non risponde' });
    await through(app, unreachable, async () => {
      // A page that remembers nothing: what it shows was saved.
      await app.page.reload();
      await app.page.locator('[data-compose-main]').waitFor();
      await day(app, 1);
      await old.waitFor();
      await shown(app, 'Per domani').first().waitFor();
      await app.button('Oggi').click();
      await shown(app, 'Visita dal notaio').first().waitFor();
      await app.button(/^Squadra/, app.sidebar).waitFor();
    });
    await refresh(app);
    await old.waitFor({ state: 'hidden' });
  }],
  ['In una finestra stretta: i giorni della settimana, i punti del mese e il pulsante per aggiungere', async (app) => {
    await day(app);
    const cdp = await app.session.context.newCDPSession(app.page);
    try {
      // Narrower than the program lets a person make it: what a high zoom leaves.
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 900, deviceScaleFactor: 0, mobile: false });
      await app.button('Settimana').click();
      const strip = app.page.getByRole('group', { name: 'Settimana', exact: true });
      const other = await strip.locator('button[aria-pressed="false"]').first().getAttribute('aria-label');
      await app.button(other, strip).click();
      await until('that day is chosen', async () => (await app.button(other, strip).getAttribute('aria-pressed')) === 'true');
      assert.equal(named(await slot(app, 'schedule-day-column').getAttribute('data-date')), other);
      await app.button('Mese').click();
      await app.page.locator('[data-slot="schedule"][data-view="month"]').waitFor();
      if (await app.button('Oggi').isEnabled()) await app.button('Oggi').click();
      const [one] = [15, 16].map((n) => `${date(0).slice(0, 8)}${n}`).filter((d) => named(d) !== other);
      await app.button(monthButton(one)).click();
      await slot(app, 'schedule-month-agenda').getByRole('heading', { name: named(one) }).waitFor();
      await app.button(`Aggiungi un evento: ${named(one, { month: 'short', day: 'numeric' })}`).click();
      await title(app).fill('Dalla finestra stretta');
      await save(app);
      const made = await onGoogle(app, 'Dalla finestra stretta');
      assert.deepEqual([made.start.dateTime.slice(0, 10), ...hours(made)], [one, '09:00', '10:00']);
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride');
      await cdp.detach();
      await app.sidebar.waitFor();
    }
  }],
  ['«Promemoria riunioni» e «Anticipo del promemoria»: l’avviso compare, si chiude e si spegne', async (app) => {
    const set = async (on, lead) => {
      await app.section('Riunioni');
      const flip = app.page.getByRole('switch', { name: 'Promemoria riunioni' });
      await until('the switch answers', () => flip.isEnabled());
      if ((await flip.isChecked()) !== on) await flip.press('Space');
      if (on) await app.choose('Anticipo del promemoria', lead === 1 ? '1 minuto prima' : `${lead} minuti prima`);
      const keep = app.button('Salva modifiche');
      await until('the choice is saved', async () => {
        if (await keep.isEnabled()) await keep.click({ timeout: 1000 });
        const { settings } = await app.invoke('workspace_snapshot');
        return settings.meeting_reminders === on && (!on || settings.reminder_lead_minutes === lead);
      });
    };
    let browser;
    const at = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
    for (const [name, minutes] of [['Prima chiamata', 7], ['Seconda chiamata', 8]]) await app.calendar('create_event', { calendar_id: 'local', idempotency_key: name, title: name, start: at(minutes), end: at(minutes + 30), meeting_link: `https://meet.jit.si/prova-${minutes}` });
    try {
      await set(true, 10);
      // The program looks at the clock every 15 seconds. The reminder is a window of its own.
      const opened = await app.reminders(40000);
      const { page } = opened;
      browser = opened.browser;
      const first = page.getByRole('region', { name: 'Promemoria: Prima chiamata' });
      const second = page.getByRole('region', { name: 'Promemoria: Seconda chiamata' });
      for (const chip of [first, second]) for (const name of ['Entra', 'Entra e registra']) await app.button(name, chip).waitFor();
      // A press in its first moments is ignored: it was meant for the window below.
      await until('«Chiudi» takes the first away', async () => {
        if (await first.isVisible()) await app.button('Chiudi', first).click({ timeout: 1000 });
        return !(await first.isVisible());
      });
      await second.waitFor();
      await set(false);
      await app.noReminders(page);
    } finally {
      await browser?.close();
      await set(true, 1);
    }
  }],
  ['Se Google revoca il permesso, cambiare giorno mostra «Ricollega Google Calendar», che lo riporta', async (app) => {
    await day(app);
    app.google.oauth.revoke(ME, 'https://www.googleapis.com/auth/calendar.events');
    await app.button('Giorno successivo').click();
    const again = app.button(/^Ricollega Google Calendar/, app.sidebar);
    await again.waitFor();
    assert.equal(await app.page.getByText(/authentication credentials/).count(), 0, 'Google’s own words are not shown');
    // The appointments of the last sync stay, and the page says why they may be old.
    const missing = app.page.getByText('Manca l’accesso a Google Calendar');
    await missing.waitFor();
    await day(app);
    await shown(app, 'Visita dal notaio').first().waitFor();
    await again.click();
    await app.approve(ME, CALENDAR);
    await app.page.getByText('Google Calendar collegato', { exact: true }).first().waitFor();
    await missing.waitFor({ state: 'hidden' });
    await app.button(/^Calendario principale/, app.sidebar).waitFor();
    await day(app);
    await shown(app, 'Visita dal notaio').first().waitFor();
  }],
  ['Il permesso dato mentre si guarda la posta non va perso', async (app) => {
    // Before entering: the readings that entering starts find the permission gone, whichever comes first.
    app.google.oauth.revoke(ME, 'https://www.googleapis.com/auth/calendar.events');
    await enter(app);
    await app.button(/^Ricollega Google Calendar/, app.sidebar).click();
    await until('the program waits on Google’s page', () => app.invoke('google_sign_in_page'));
    await app.place('Posta');
    await app.row('Benvenuta in studio').first().waitFor();
    await enter(app);
    await app.button(/^Collegamento…/, app.sidebar).waitFor();
    await app.place('Posta');
    await app.row('Benvenuta in studio').first().waitFor();
    await app.approve(ME, CALENDAR);
    await until('nothing waits any more', async () => !(await app.invoke('google_sign_in_page')));
    await enter(app);
    await app.button(/^Ricollega Google Calendar/, app.sidebar).waitFor({ state: 'hidden' });
    await app.button(/^Calendario principale/, app.sidebar).waitFor();
  }],
].map(([name, run]) => [name, tidy(run)]);
