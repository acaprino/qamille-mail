// The calendar: consent, reading, creating, changing and deleting, always checked on Google's side.
import { assert, FRIEND, ME, until } from '../support/live-app.mjs';
import { pickDate } from '../support/dates.mjs';
import { date } from './dati.mjs';

const team = 'squadra@group.calendar.example.invalid';
const EVENTS = '[data-slot="schedule-time-block"], [data-slot="schedule-span-bar"], [data-slot="schedule-event-item"]';
const shown = (app, title) => app.page.locator(EVENTS).filter({ hasText: title });
const sheet = (app) => app.page.locator('[data-sheet="event"]');
const google = (app, title, calendar = ME) => app.google.calendars.named(calendar, title);
const enter = async (app) => { await app.place('Calendario'); await app.button('Oggi').waitFor(); };
const day = async (app) => { await enter(app); await app.page.getByRole('radio', { name: 'Giorno' }).or(app.button('Giorno')).first().click(); await app.button('Oggi').click(); };
const refresh = (app) => app.button('Sincronizza i calendari visibili').click();
async function openEvent(app, title) {
  const found = shown(app, title).first();
  await found.waitFor();
  const trigger = found.locator('[data-slot="schedule-time-block-trigger"]');
  await ((await trigger.count()) ? trigger : found).click();
  await sheet(app).waitFor();
}
async function fresh(app, { title, from, to, calendar }) {
  await app.button('Nuovo evento').click();
  await sheet(app).getByLabel(/^Titolo/).fill(title);
  if (calendar) await app.choose('Calendario', calendar, sheet(app));
  if (from) { await sheet(app).getByLabel('Ora di inizio').fill(from); await sheet(app).getByLabel('Ora di fine').fill(to); }
}
async function save(app) {
  await app.button('Salva', sheet(app)).click();
  await sheet(app).waitFor({ state: 'hidden' });
}
async function scope(app, option) { await app.choose('Applica a', option, sheet(app)); }
async function remove(app) {
  await app.button('Elimina', sheet(app)).click();
  await app.page.getByRole('alertdialog').or(app.page.getByRole('dialog')).last().getByRole('button', { name: 'Elimina', exact: true }).click();
  await sheet(app).waitFor({ state: 'hidden' });
}
const hour = (event, side = 'start') => event[side].dateTime.slice(11, 16);

export default [
  ['«Collega Google Calendar» mostra calendari ed eventi', async (app) => {
    await enter(app);
    await app.button(/^Collega Google Calendar/, app.sidebar).first().click();
    const page = await app.approve();
    assert.match(page.searchParams.get('scope'), /calendar\.events/);
    for (const name of [/^Calendario principale/, /^Squadra/, /^Festivi/]) await app.button(name, app.sidebar).waitFor();
    await day(app);
    for (const title of ['Visita dal notaio', 'Trasferta', 'Riunione settimanale', 'Allineamento squadra', 'Festa patronale', 'Pranzo con Bruno']) await shown(app, title).first().waitFor();
  }],
  ['Giorno, Settimana, Mese, avanti, indietro e Oggi', async (app) => {
    await enter(app);
    for (const view of ['Mese', 'Settimana', 'Giorno']) {
      await app.page.getByRole('radio', { name: view }).or(app.button(view)).first().click();
      await shown(app, 'Visita dal notaio').first().or(app.page.locator('[data-slot="schedule-more-trigger"]').first()).first().waitFor();
    }
    await app.button('Periodo successivo').click();
    await shown(app, 'Visita dal notaio').waitFor({ state: 'hidden' });
    await shown(app, 'Riunione settimanale').waitFor();
    await app.button('Oggi').click();
    await shown(app, 'Visita dal notaio').waitFor();
    await app.button('Periodo precedente').click();
    await shown(app, 'Visita dal notaio').waitFor({ state: 'hidden' });
  }],
  ['Un evento nuovo con invitato e Meet arriva su Google', async (app) => {
    await day(app);
    await fresh(app, { title: 'Riunione però nuova', from: '15:30', to: '16:15' });
    await sheet(app).getByLabel('Luogo').fill('Sala grande');
    await sheet(app).getByLabel(/^Invitati/).fill(FRIEND);
    await sheet(app).getByText('Aggiungi videochiamata Google Meet').click();
    await sheet(app).getByLabel('Note', { exact: true }).fill('Portare il contratto');
    await save(app);
    const [event] = await until('the event on Google', () => google(app, 'Riunione però nuova').length && google(app, 'Riunione però nuova'));
    assert.equal(event.start.dateTime.slice(0, 10), date(0));
    assert.deepEqual([hour(event), hour(event, 'end')], ['15:30', '16:15']);
    assert.equal(event.location, 'Sala grande');
    assert.equal(event.description, 'Portare il contratto');
    assert.deepEqual(event.attendees.map((a) => a.email), [FRIEND]);
    assert.ok(event.hangoutLink);
    assert.deepEqual(app.google.calendars.notified.at(-1).to, [FRIEND]);
    await openEvent(app, 'Riunione però nuova');
    await app.button('Partecipa', sheet(app)).waitFor();
  }],
  ['Cambiare titolo e ora non tocca le risposte degli invitati', async (app) => {
    await day(app);
    await openEvent(app, 'Pranzo con Bruno');
    await sheet(app).getByLabel(/^Titolo/).fill('Pranzo spostato');
    await sheet(app).getByLabel('Ora di inizio').fill('13:00');
    await save(app);
    const [event] = await until('the change on Google', () => google(app, 'Pranzo spostato').length && google(app, 'Pranzo spostato'));
    assert.deepEqual([hour(event), hour(event, 'end')], ['13:00', '14:00']);
    assert.deepEqual(event.attendees.map((a) => a.responseStatus), ['accepted', 'accepted']);
    await shown(app, 'Pranzo spostato').first().waitFor();
  }],
  ['Da un’ora precisa a tutto il giorno e ritorno', async (app) => {
    await day(app);
    await fresh(app, { title: 'Cambio di durata', from: '17:00', to: '18:00' });
    await save(app);
    await openEvent(app, 'Cambio di durata');
    await sheet(app).getByText('Tutto il giorno', { exact: true }).click();
    await save(app);
    await until('all day on Google', () => google(app, 'Cambio di durata')[0].start.date === date(0) && google(app, 'Cambio di durata')[0].end.date === date(1));
    await openEvent(app, 'Cambio di durata');
    await sheet(app).getByText('Tutto il giorno', { exact: true }).click();
    await save(app);
    await until('timed on Google', () => google(app, 'Cambio di durata')[0].start.dateTime && !google(app, 'Cambio di durata')[0].start.date);
  }],
  ['Un evento di più giorni ha la data di fine giusta', async (app) => {
    await day(app);
    await fresh(app, { title: 'Fiera' });
    await sheet(app).getByText('Tutto il giorno', { exact: true }).click();
    await pickDate(app.page, sheet(app).getByLabel('Data di fine'), date(2));
    await save(app);
    const [event] = await until('the fair on Google', () => google(app, 'Fiera').length && google(app, 'Fiera'));
    assert.deepEqual([event.start.date, event.end.date], [date(0), date(3)]);
  }],
  ['«Elimina» cancella l’evento anche su Google', async (app) => {
    await day(app);
    await openEvent(app, 'Cambio di durata');
    await remove(app);
    await until('gone from Google', () => !google(app, 'Cambio di durata').length);
    await shown(app, 'Cambio di durata').waitFor({ state: 'hidden' });
  }],
  ['Un evento che si ripete: uno solo, i successivi, tutta la serie', async (app) => {
    await day(app);
    await fresh(app, { title: 'Ginnastica', from: '07:00', to: '07:30' });
    await app.choose('Ripeti', 'Ogni giorno', sheet(app));
    await save(app);
    const [master] = await until('the series on Google', () => google(app, 'Ginnastica').length && google(app, 'Ginnastica'));
    assert.deepEqual(master.recurrence, ['RRULE:FREQ=DAILY']);
    const next = async () => { await app.button('Periodo successivo').click(); };
    await next();
    await openEvent(app, 'Ginnastica');
    await sheet(app).getByLabel(/^Titolo/).fill('Ginnastica al parco');
    await save(app);
    await until('one occurrence changed', () => google(app, 'Ginnastica al parco')[0]?.recurringEventId === master.id);
    await next();
    await openEvent(app, 'Ginnastica');
    await scope(app, 'Questo e i successivi');
    await remove(app);
    await until('the series ends before', () => /UNTIL=/.test(app.google.calendars.events.get(ME).get(master.id).recurrence[0]));
    await shown(app, 'Ginnastica').waitFor({ state: 'hidden' });
    await day(app);
    await openEvent(app, 'Ginnastica');
    await scope(app, 'Tutta la serie');
    await remove(app);
    await until('no series on Google', () => !google(app, 'Ginnastica').length);
  }],
  ['Un evento nel calendario «Squadra» e uno sul computer', async (app) => {
    await day(app);
    await fresh(app, { title: 'Nel calendario di squadra', from: '18:00', to: '18:30', calendar: /^Squadra/ });
    await save(app);
    await until('in the team calendar', () => google(app, 'Nel calendario di squadra', team).length === 1);
    await fresh(app, { title: 'Solo qui', from: '19:00', to: '19:30', calendar: /questo computer/ });
    await save(app);
    await shown(app, 'Solo qui').first().waitFor();
    assert.equal(google(app, 'Solo qui').length, 0);
  }],
  ['Un calendario in sola lettura non si modifica', async (app) => {
    await day(app);
    await openEvent(app, 'Festa patronale');
    await sheet(app).getByText('Questo calendario è in sola lettura.').waitFor();
    assert.equal(await app.button('Salva', sheet(app)).count(), 0);
    await app.button('Chiudi', sheet(app)).first().click();
  }],
  ['Ciò che cambia su Google Calendar arriva con «Sincronizza»', async (app) => {
    await day(app);
    const [event] = google(app, 'Visita dal notaio');
    app.google.calendars.save(ME, { ...event, summary: 'Visita rimandata' });
    await refresh(app);
    await shown(app, 'Visita rimandata').first().waitFor();
    await shown(app, 'Visita dal notaio').waitFor({ state: 'hidden' });
  }],
  ['Un calendario si nasconde e si mostra', async (app) => {
    await day(app);
    const row = app.button(/^Squadra/, app.sidebar);
    await row.click();
    await shown(app, 'Allineamento squadra').waitFor({ state: 'hidden' });
    await row.click();
    await shown(app, 'Allineamento squadra').first().waitFor();
  }],
  ['Una bozza di evento chiusa si riprende', async (app) => {
    await day(app);
    await fresh(app, { title: 'Da finire' });
    await app.button('Chiudi', sheet(app)).first().click();
    await app.button('Riprendi la bozza').click();
    assert.equal(await sheet(app).getByLabel(/^Titolo/).inputValue(), 'Da finire');
    await app.button('Scarta modifiche', sheet(app)).click();
    assert.equal(google(app, 'Da finire').length, 0);
  }],
  ['Un token scaduto non perde eventi', async (app) => {
    await day(app);
    app.google.calendars.expiredTokens = true;
    app.google.calendars.put(ME, { summary: 'Dopo la scadenza', start: { dateTime: new Date(Date.parse(`${date(0)}T19:30:00Z`)).toISOString() }, end: { dateTime: new Date(Date.parse(`${date(0)}T20:00:00Z`)).toISOString() } });
    try {
      await refresh(app);
      await shown(app, 'Dopo la scadenza').first().waitFor();
    } finally { app.google.calendars.expiredTokens = false; }
  }],
  ['Se Google revoca il permesso, «Ricollega Google Calendar» lo riporta', async (app) => {
    await enter(app);
    app.google.oauth.revoke(ME, 'https://www.googleapis.com/auth/calendar.events');
    await refresh(app);
    const again = app.button(/^Ricollega Google Calendar/, app.sidebar);
    await again.waitFor();
    await again.click();
    await app.approve();
    await app.button(/^Calendario principale/, app.sidebar).waitFor();
    await day(app);
    await shown(app, 'Visita rimandata').first().waitFor();
  }],
];
