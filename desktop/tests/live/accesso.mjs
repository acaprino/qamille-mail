// The accounts: the first screen, Google's consent, a refusal, an app password, taking a mailbox away, what fails and starts again.
import { CLIENT, compose } from '../support/fake-google/index.mjs';
import { assert, ME, OTHER, until } from '../support/live-app.mjs';
import { ALBA, BRUNO } from './dati.mjs';
import { answering, narrow, silently } from './posta.mjs';

const configured = (app) => app.page.getByRole('list', { name: 'Account configurati' });
const signIn = (app) => app.page.getByRole('dialog', { name: 'Accedi con Google' });
const guide = (app) => app.page.getByRole('dialog', { name: 'Come attivare l\'accesso Google' });
const accounts = async (app) => (await app.invoke('workspace_snapshot')).accounts.map((a) => a.email);
const question = (app, email) => app.page.locator('[data-slot="note"]').filter({ hasText: `Rimuovere ${email} da questo computer?` });
const waits = (app) => until('the program waits on Google’s page', () => app.invoke('google_sign_in_page')).then((page) => new URL(page));
const arrives = (app, subject) => app.box.add(compose({ from: BRUNO, to: ALBA, subject, body: subject }));

async function appPassword(app, name, email, password) {
  await app.section('Account');
  const field = app.field('Nome dell\'account');
  if (!(await field.isVisible())) await app.button('Usa una password per le app di Google').click();
  await field.fill(name);
  await app.page.getByLabel(/^Email/).fill(email);
  await app.page.getByLabel(/^Password per le app/).fill(password);
  await app.button('Collega account').click();
}
async function removeMailbox(app, email) {
  await app.section('Account');
  await app.button(`Rimuovi la casella ${email}`).click();
  await app.button('Rimuovi', question(app, email)).click();
  await until(`${email} is gone`, async () => !(await accounts(app)).includes(email), { timeout: 60000 });
}

export default [
  ['«Collega un account Google» porta la posta sullo schermo', async (app) => {
    await app.button('Collega un account Google').click();
    const page = await app.approve();
    assert.equal(page.searchParams.get('access_type'), 'offline');
    await app.row('Benvenuta in studio').first().waitFor({ timeout: 60000 });
    assert.deepEqual(await accounts(app), [ME]);
  }],
  ['«Rimuovi la casella» toglie posta e bozze da qui e lascia Gmail com’è', async (app) => {
    await app.write({ subject: 'Bozza della casella', body: 'Da controllare' });
    await app.button('Salva e chiudi la bozza', app.composer).click();
    await app.section('Account');
    const remove = app.button(`Rimuovi la casella ${ME}`);
    await remove.click();
    await app.button('Annulla', question(app, ME)).click();
    await question(app, ME).waitFor({ state: 'hidden' });
    assert.deepEqual(await accounts(app), [ME]);
    await remove.click();
    await app.button('Controlla le bozze', question(app, ME)).click();
    await app.page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Bozza della casella/ }).waitFor();
    const held = app.box.messages.length;
    await removeMailbox(app, ME);
    assert.deepEqual((await app.invoke('workspace_snapshot')).drafts, []);
    await app.folder('Posta in arrivo');
    await app.button('Collega un account Google').waitFor();
    assert.equal(await app.row('Benvenuta in studio').count(), 0);
    assert.equal(app.box.messages.length, held);
  }],
  ['Senza caselle: «Collega un account», la guida e «Opzioni sviluppatore»', async (app) => {
    const mine = app.page.getByRole('heading', { name: 'I tuoi account email' });
    await app.folder('Posta in arrivo');
    await narrow(app, async () => {
      await app.button('Collega un account').click();
      await mine.waitFor();
    });
    await app.folder('Posta in arrivo');
    await app.button('Un altro indirizzo o provider').click();
    await mine.waitFor();
    await app.button('Come attivare l\'accesso Google').click();
    await answering(app, 'open_link', null, async (asked) => {
      const links = await guide(app).getByRole('link').all();
      assert.ok(links.length >= 8, `${links.length} links`);
      for (const [index, link] of links.entries()) {
        await link.click();
        assert.equal((await until('the link is asked', async () => (await asked())[index])).url, await link.getAttribute('href'));
      }
    });
    await app.button('Chiudi', guide(app)).last().click();
    await guide(app).waitFor({ state: 'hidden' });
    await app.button('Come attivare l\'accesso Google').click();
    await app.button('Inserisci credenziali', guide(app)).click();
    const id = app.field('ID client desktop di Google');
    await until('the field has the focus', () => id.evaluate((field) => field === document.activeElement));
    const save = async (client, secret) => {
      await id.fill(client);
      await app.page.getByLabel('Client secret di Google').fill(secret);
      await app.button('Salva configurazione Google').click();
      await until('the client is stored', async () => {
        const { settings, has_google_secret } = await app.invoke('workspace_snapshot');
        return settings.google_client_id === client && has_google_secret;
      });
      await app.button('Accedi con Google').click();
      assert.equal((await waits(app)).searchParams.get('client_id'), client);
      await app.button('Annulla accesso', signIn(app)).click();
      await signIn(app).waitFor({ state: 'hidden' });
    };
    await save('un-altro.apps.googleusercontent.com', 'un-altro-segreto');
    await save(CLIENT.id, CLIENT.secret);
  }],
  ['«Nascondi» lascia andare avanti l’accesso, «Mostra avanzamento accesso» lo riapre', async (app) => {
    await app.section('Account');
    await app.button('Accedi con Google').click();
    await waits(app);
    await app.button('Nascondi', signIn(app)).click();
    await signIn(app).waitFor({ state: 'hidden' });
    await app.button('Mostra avanzamento accesso').click();
    await signIn(app).waitFor();
    await app.approve();
    await until('the account is back', async () => (await accounts(app)).includes(ME), { timeout: 60000 });
    await signIn(app).waitFor({ state: 'hidden' });
    await app.folder('Posta in arrivo');
    await app.row('Benvenuta in studio').first().waitFor({ timeout: 60000 });
  }],
  ['Annullare l’accesso dalla finestra lascia le cose come sono', async (app) => {
    await app.section('Account');
    await app.button('Aggiungi un account Google').click();
    await waits(app);
    await app.button('Annulla accesso').click();
    await signIn(app).waitFor({ state: 'hidden' });
    await until('the program waits no more', async () => await app.invoke('google_sign_in_page') === null);
    assert.deepEqual(await accounts(app), [ME]);
  }],
  ['Un rifiuto sulla pagina di Google si legge, si apre la guida e si può riprovare', async (app) => {
    await app.section('Account');
    await app.button('Aggiungi un account Google').click();
    await app.approve(OTHER, { deny: true });
    await app.button('Come attivare l\'accesso Google', signIn(app)).click();
    await app.button('Chiudi', guide(app)).last().click();
    await app.button('Aggiungi un account Google').click();
    const refused = await app.approve(OTHER, { deny: true });
    await app.button('Riprova', signIn(app)).click();
    await until('Google is asked again', async () => {
      const page = await app.invoke('google_sign_in_page');
      return page && new URL(page).href !== refused.href;
    });
    await app.button('Annulla accesso', signIn(app)).click();
    await signIn(app).waitFor({ state: 'hidden' });
    assert.deepEqual(await accounts(app), [ME]);
  }],
  ['Una password per le app sbagliata non collega nulla, quella giusta sì', async (app) => {
    await appPassword(app, 'Studio', OTHER, 'sbagliatasbaglia');
    await app.page.getByText(/Google ha rifiutato questo indirizzo e questa password/).first().waitFor();
    assert.deepEqual(await accounts(app), [ME]);
    // As Google shows it: in four groups.
    await appPassword(app, 'Studio', OTHER, 'abcd efgh ijkl mnop');
    await until('two accounts', async () => (await accounts(app)).length === 2);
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
    arrives(app, 'Dopo il nuovo accesso');
    await again.click();
    const page = await app.approve();
    assert.equal(page.searchParams.get('login_hint'), ME);
    await again.waitFor({ state: 'hidden', timeout: 60000 });
    await app.folder('Posta in arrivo');
    await app.row('Dopo il nuovo accesso').waitFor({ timeout: 60000 });
  }],
  ['Una sincronizzazione non riuscita si legge, l’avviso si chiude e «Riprova» porta la posta', async (app) => {
    const failed = app.page.getByText('Sincronizzazione non riuscita', { exact: true });
    await answering(app, 'sync_mail', { code: 'mail', message: 'Prova di errore' }, async () => {
      await app.button('Sincronizza posta').click();
      await failed.waitFor();
    }, { error: true });
    const notice = app.button(/^Chiudi la notifica: .*Prova di errore/);
    await notice.click();
    await notice.waitFor({ state: 'hidden' });
    await silently(app, async () => {
      arrives(app, 'Con «Riprova»');
      await app.button('Riprova', failed.locator('xpath=..')).click();
      await app.row('Con «Riprova»').waitFor();
    });
    await failed.waitFor({ state: 'hidden' });
  }],
  ['Se lo spazio di lavoro non si apre, «Riprova» lo apre', async (app) => {
    // Stays in the page's scripts for the whole suite: it acts only when this step asks for it.
    await app.page.addInitScript(() => {
      if (window.top !== window || !sessionStorage.getItem('live-fail-start')) return;
      sessionStorage.removeItem('live-fail-start');
      const real = window.fetch;
      window.fetch = (url, options) => {
        if (!String(url).endsWith('/workspace_snapshot')) return real(url, options);
        window.fetch = real;
        return Promise.resolve(new Response(JSON.stringify({ code: 'storage', message: 'Prova di avvio' }), { headers: { 'Tauri-Response': 'error', 'content-type': 'application/json' } }));
      };
    });
    await app.page.evaluate(() => sessionStorage.setItem('live-fail-start', '1'));
    await app.page.reload();
    await app.page.getByRole('heading', { name: 'Qamille non è riuscito ad aprire il tuo spazio di lavoro' }).waitFor();
    await app.page.getByRole('alert').filter({ hasText: 'Prova di avvio' }).waitFor();
    await app.button('Riprova').click();
    await app.row('Benvenuta in studio').first().waitFor();
  }],
  ['Molta posta vecchia da leggere: «Lascia così» e «Segna come letti»', async (app) => {
    const old = new Date(Date.now() - 60 * 86_400_000);
    const boxes = [];
    for (const [email, choice] of [['primo.archivio@example.invalid', 'Lascia così'], ['secondo.archivio@example.invalid', 'Segna come letti quelli più vecchi di 30 giorni']]) {
      const box = app.google.addPerson(email, 'Archivio', { password: 'abcdefghijklmnop' });
      // The first sync takes the newest 200: the notice counts the unread ones the history brings, over 100.
      for (let i = 1; i <= 320; i++) box.add(compose({ from: BRUNO, to: email, subject: `Arretrato ${i}`, body: 'Vecchio.', date: old }), { date: old });
      boxes.push(box);
      await appPassword(app, 'Archivio', email, 'abcdefghijklmnop');
      const dialog = app.page.getByRole('dialog', { name: 'Molta posta vecchia da leggere' });
      await dialog.getByText(email).waitFor({ timeout: 60000 });
      await app.button(choice, dialog).click();
      await dialog.waitFor({ state: 'hidden' });
    }
    const unread = (box) => box.messages.filter((m) => !m.flags.has('\\Seen')).length;
    await until('the second mailbox is read on Gmail', () => !unread(boxes[1]), { timeout: 60000 });
    assert.equal(unread(boxes[0]), 320);
    for (const box of boxes) await removeMailbox(app, box.email);
    assert.deepEqual((await accounts(app)).sort(), [ME, OTHER].sort());
  }],
];
