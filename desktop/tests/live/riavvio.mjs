// Quitting and starting again: nothing is lost and nothing has to be set up twice.
import { assert, FRIEND, until } from '../support/live-app.mjs';

export default [
  ['Dopo il riavvio ci sono ancora caselle, posta, eventi, contatti, bozze e impostazioni', async (app) => {
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Bozza prima di uscire', body: 'Resto qui' });
    await until('the draft is saved', async () => (await app.invoke('workspace_snapshot')).drafts.some((d) => d.subject === 'Bozza prima di uscire' && d.body.includes('Resto qui')));
    const before = await app.invoke('workspace_snapshot');
    const events = (await app.invoke('list_events')).length;
    await app.restart();
    await app.page.locator('[data-compose-main]').waitFor();
    const after = await app.invoke('workspace_snapshot');
    assert.deepEqual(after.accounts.map((a) => a.email), before.accounts.map((a) => a.email));
    assert.equal(after.settings.user_name, before.settings.user_name);
    assert.ok(after.drafts.some((d) => d.subject === 'Bozza prima di uscire'));
    assert.equal((await app.invoke('list_events')).length, events);
    await app.folder('Posta in arrivo');
    await app.row('Benvenuta in studio').first().waitFor();
    await app.place('Rubrica');
    await app.page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /Bruno Verdi/ }).first().waitFor();
  }],
  ['Dopo il riavvio si riceve e si invia senza un nuovo accesso', async (app) => {
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Dopo il riavvio', body: 'Tutto come prima' });
    await app.send();
    await app.sent('Dopo il riavvio');
    await app.button('Sincronizza posta').click();
    await until('no account asks to sign in', async () => !(await app.button(/^Ricollega/).count()));
  }],
];
