// Meetings and the history of what happened. This computer has no microphone: a recording that cannot start must say so.
import { assert, ME, until } from '../support/live-app.mjs';

const list = (app) => app.page.getByRole('region', { name: 'Elenco riunioni' });

export default [
  ['Le prossime riunioni vengono dal calendario, con il pulsante per entrare', async (app) => {
    const start = new Date(Date.now() + 2 * 3_600_000);
    const link = 'https://meet.google.com/abc-test-xyz';
    app.google.calendars.put(ME, { summary: 'Riunione di cantiere', hangoutLink: link, conferenceData: { entryPoints: [{ entryPointType: 'video', uri: link }] }, start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 3_600_000).toISOString() } });
    await app.place('Calendario');
    await app.button('Sincronizza i calendari visibili').click();
    await until('the event is here', async () => (await app.invoke('list_events')).some((e) => e.title === 'Riunione di cantiere'), { timeout: 60000 });
    await app.place('Riunioni');
    await list(app).getByText('Riunione di cantiere').first().waitFor();
  }],
  ['«Cerca nelle trascrizioni» risponde anche quando non c’è nulla', async (app) => {
    await app.place('Riunioni');
    const search = app.page.getByRole('searchbox', { name: 'Cerca nelle trascrizioni' });
    await search.fill('parola che nessuno ha detto');
    await list(app).getByText('Cerco…').waitFor({ state: 'hidden' });
    assert.equal(await list(app).getByText('La ricerca non è riuscita').count(), 0);
    await search.fill('');
    await list(app).getByText('Riunione di cantiere').first().waitFor();
  }],
  ['«Registra ora» registra, o dice perché non può', async (app) => {
    await app.place('Riunioni');
    await app.button('Registra ora').click();
    const form = app.page.getByRole('dialog', { name: 'Registra ora' });
    await form.getByLabel('Nome (facoltativo)').fill('Prova di registrazione');
    await app.button('Registra', form).click();
    const state = async () => (await app.invoke('meeting_capture_status')).state;
    await until('a recording or a reason', async () => (await state()) === 'recording' || (await app.page.getByText(/microfono|audio|dispositiv/i).filter({ visible: true }).count()) > 0);
    if ((await state()) === 'recording') {
      await app.button('Termina').first().click();
      await until('the recording ends', async () => (await state()) !== 'recording', { timeout: 60000 });
    }
  }],
  ['La cronologia elenca ciò che è successo, e i filtri la dividono', async (app) => {
    await app.folder('Cronologia delle attività');
    const page = app.page.getByRole('region', { name: 'Cronologia delle attività' });
    await page.locator('[data-activity-seq]').first().waitFor();
    for (const name of ['Azioni', 'Eventi', 'Errori', 'Tutto']) {
      await page.getByRole('radio', { name }).or(page.getByRole('button', { name, exact: true })).first().click();
      await page.locator('[data-activity-seq]').first().or(page.getByText('Nessuna attività')).first().waitFor();
    }
    assert.equal(await page.getByText('La cronologia non è disponibile in questo momento.').count(), 0);
  }],
];
