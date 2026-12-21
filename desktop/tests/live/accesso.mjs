// The first sign-in and the accounts: the button of the first screen, Google's consent, a refusal, an app password.
import { assert, ME, OTHER, until } from '../support/live-app.mjs';

const configured = (app) => app.page.getByRole('list', { name: 'Account configurati' });

export default [
  ['«Collega un account Google» porta la posta sullo schermo', async (app) => {
    await app.button('Collega un account Google').click();
    const page = await app.approve();
    assert.equal(page.searchParams.get('access_type'), 'offline');
    await app.row('Benvenuta in studio').first().waitFor({ timeout: 60000 });
    const { accounts } = await app.invoke('workspace_snapshot');
    assert.deepEqual(accounts.map((a) => a.email), [ME]);
  }],
  ['Annullare l’accesso dalla finestra lascia le cose come sono', async (app) => {
    await app.section('Account');
    await app.button('Aggiungi un account Google').click();
    await until('the program waits on Google’s page', () => app.invoke('google_sign_in_page'));
    await app.button('Annulla accesso').click();
    await app.page.getByRole('dialog', { name: 'Accedi con Google' }).waitFor({ state: 'hidden' });
    assert.equal((await app.invoke('workspace_snapshot')).accounts.length, 1);
  }],
  ['Un rifiuto sulla pagina di Google si legge e si può riprovare', async (app) => {
    await app.section('Account');
    await app.button('Aggiungi un account Google').click();
    await app.approve(OTHER, { deny: true });
    const dialog = app.page.getByRole('dialog', { name: 'Accedi con Google' });
    await app.button('Riprova', dialog).waitFor();
    await app.button('Chiudi', dialog).last().click();
    assert.equal((await app.invoke('workspace_snapshot')).accounts.length, 1);
  }],
  ['Una password per le app sbagliata non collega nulla, quella giusta sì', async (app) => {
    await app.section('Account');
    await app.button('Usa una password per le app di Google').click();
    await app.field('Nome dell\'account').fill('Studio');
    await app.page.getByLabel(/^Email/).fill(OTHER);
    const password = app.page.getByLabel(/^Password per le app/);
    await password.fill('sbagliatasbaglia');
    await app.button('Collega account').click();
    await app.page.getByText(/password|credenzial|accesso/i).filter({ visible: true }).first().waitFor();
    await until('the first try is over', () => app.google.requests && app.button('Collega account').isEnabled());
    assert.equal((await app.invoke('workspace_snapshot')).accounts.length, 1);
    await password.fill('abcd efgh ijkl mnop');
    await app.button('Collega account').click();
    await until('two accounts', async () => (await app.invoke('workspace_snapshot')).accounts.length === 2);
    await configured(app).getByText(OTHER).first().waitFor();
    await app.folder('Posta in arrivo');
    await app.row('Solo per lo studio').first().waitFor({ timeout: 60000 });
  }],
  ['Con un accesso revocato la riga dice «Ricollega» e l’accesso torna', async (app) => {
    app.google.oauth.revoke(ME);
    for (const session of app.google.imapSessions) session.destroy?.();
    await app.section('Account');
    await app.button('Sincronizza posta').click();
    const again = app.button(`Ricollega ${ME}`);
    await again.waitFor({ timeout: 60000 });
    await again.click();
    const page = await app.approve();
    assert.equal(page.searchParams.get('login_hint'), ME);
    await again.waitFor({ state: 'hidden', timeout: 60000 });
    app.google.mailbox(ME).add(await message('Dopo il nuovo accesso'));
    await app.folder('Posta in arrivo');
    await app.button('Sincronizza posta').click();
    await app.row('Dopo il nuovo accesso').waitFor({ timeout: 60000 });
  }],
];
async function message(subject) {
  const [{ compose }, { ALBA, BRUNO }] = await Promise.all([import('../support/fake-google/index.mjs'), import('./dati.mjs')]);
  return compose({ from: BRUNO, to: ALBA, subject, body: subject });
}
