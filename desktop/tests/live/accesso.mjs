// The accounts: the first screen, Google's consent, a refusal, an app password, taking a mailbox away, what fails and starts again.
import { CLIENT, compose } from '../support/fake-google/index.mjs';
import { assert, MAIL, ME, OTHER, until } from '../support/live-app.mjs';
import { ALBA, BRUNO } from './dati.mjs';
import { answering, narrow, silently } from './posta.mjs';

const configured = (app) => app.page.getByRole('list', { name: 'Account configurati' });
const signIn = (app) => app.page.getByRole('dialog', { name: 'Accedi con Google' });
const guide = (app) => app.page.getByRole('dialog', { name: 'Come attivare l\'accesso Google' });
const accounts = async (app) => (await app.invoke('workspace_snapshot')).accounts.map((a) => a.email);
const adding = (app) => app.page.getByRole('dialog', { name: 'Aggiungi un account' });
const withPassword = (app) => app.page.getByRole('dialog', { name: 'Collega con una password per le app' });
const question = (app, email) => app.page.getByRole('dialog', { name: `Rimuovere ${email} da questo computer?` });
const waits = (app) => until('the program waits on Google’s page', () => app.invoke('google_sign_in_page')).then((page) => new URL(page));
const arrives = (app, subject) => app.box.add(compose({ from: BRUNO, to: ALBA, subject, body: subject }));

async function appPassword(app, name, email, password) {
  const box = withPassword(app);
  if (!(await box.isVisible())) await app.addAccount('Password per le app di Google');
  const form = [[box.getByLabel(/^Email/), email], [box.getByLabel(/^Password per le app/), password], [app.field('Nome dell\'account', box), name]];
  // The window puts the focus on its first field a frame after it opens: what is being typed elsewhere at that moment lands there.
  await until('the form holds what was typed', async () => {
    for (const [field, value] of form) await field.fill(value);
    for (const [field, value] of form) if ((await field.inputValue()) !== value) return false;
    return true;
  });
  await app.button('Collega account', box).click();
}
const askToRemove = async (app, email) => (await app.mailboxMenu(email, 'Rimuovi la casella…')).click();
async function removeMailbox(app, email) {
  await askToRemove(app, email);
  await app.button('Rimuovi la casella', question(app, email)).click();
  await until(`${email} is gone`, async () => !(await accounts(app)).includes(email), { timeout: 60000 });
}

export default [
  ['«Collega un account Google» porta la posta sullo schermo', async (app) => {
    await app.button('Collega un account Google').click();
    // Only the mail: the areas of the calendar and of the contacts, that may run after this step alone, start without theirs.
    const page = await app.approve(ME, MAIL);
    assert.ok(page.searchParams.get('scope').split(' ').includes('https://www.googleapis.com/auth/gmail.modify'));
    assert.ok(!page.searchParams.get('scope').includes('mail.google.com'));
    assert.equal(page.searchParams.get('access_type'), 'offline');
    assert.equal(page.searchParams.get('prompt'), 'select_account consent');
    await app.row('Benvenuta in studio').first().waitFor({ timeout: 60000 });
    assert.ok(app.google.gmail.log.some((entry) => entry.method === 'messages.list' && entry.email === ME));
    assert.equal(app.google.imapLog.length, 0, 'gmail.modify needs no IMAP');
    assert.deepEqual(await accounts(app), [ME]);
  }],
  ['Un nuovo accesso con tutte le caselle apre calendario e rubrica, senza un’altra pagina di Google', async (app) => {
    await app.addAccount('Google');
    const page = await app.approve();
    await signIn(app).waitFor({ state: 'hidden' });
    assert.deepEqual(await accounts(app), [ME]);
    // The browser may load its last page again: it is still there, and the connection is not refused.
    assert.match(await (await fetch(page.back)).text(), /You're signed in/);
    await app.place('Calendario');
    for (const name of [/^Calendario principale/, /^Squadra/]) await app.button(name, app.sidebar).waitFor();
    await app.place('Rubrica');
    await app.page.getByRole('list', { name: 'Contatti', exact: true }).getByRole('button', { name: /Carla Blu/ }).first().waitFor({ timeout: 60000 });
    const book = (await app.invoke('contacts_books')).find(({ label }) => label === `Google · ${ME}`);
    assert.ok(book.write_granted, 'a change is written without asking');
    assert.equal(await app.button('Consenti la lettura').count(), 0);
    assert.equal(await app.invoke('google_sign_in_page'), null);
    await app.place('Posta');
  }],
  ['«Rimuovi la casella» toglie posta e bozze da qui e lascia Gmail com’è', async (app) => {
    await app.write({ subject: 'Bozza della casella', body: 'Da controllare' });
    await app.button('Salva e chiudi la bozza', app.composer).click();
    await askToRemove(app, ME);
    await app.button('Annulla', question(app, ME)).click();
    await question(app, ME).waitFor({ state: 'hidden' });
    assert.deepEqual(await accounts(app), [ME]);
    await askToRemove(app, ME);
    await question(app, ME).getByText(/Anche le bozze locali \(\d/).waitFor();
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
  ['Senza caselle: «Aggiungi account» chiede il tipo, con la guida e «Opzioni sviluppatore»', async (app) => {
    const mine = app.page.getByRole('heading', { name: 'I tuoi account email' });
    await app.folder('Posta in arrivo');
    await narrow(app, async () => {
      await app.button('Collega un account').click();
      await mine.waitFor();
    });
    await app.folder('Posta in arrivo');
    await app.button('Un altro indirizzo o provider').click();
    await mine.waitFor();
    await app.page.getByText('Nessun account collegato', { exact: true }).waitFor();
    await app.button('Aggiungi account').click();
    await app.button(/^Posta certificata/, adding(app)).click();
    const pec = app.page.getByRole('dialog', { name: 'Collega una casella PEC' });
    assert.ok(await app.button('Collega la casella PEC', pec).isDisabled(), 'nothing is typed yet');
    await app.button('Indietro', pec).click();
    await app.button('Come attivare l\'accesso Google', adding(app)).click();
    await answering(app, 'open_link', null, async (asked) => {
      await guide(app).getByRole('link').first().waitFor();
      const links = await guide(app).getByRole('link').all();
      assert.ok(links.length >= 8, `${links.length} links`);
      for (const [index, link] of links.entries()) {
        await link.click();
        assert.equal((await until('the link is asked', async () => (await asked())[index])).url, await link.getAttribute('href'));
      }
    });
    await app.button('Chiudi', guide(app)).last().click();
    await guide(app).waitFor({ state: 'hidden' });
    await app.button('Aggiungi account').click();
    await app.button('Come attivare l\'accesso Google', adding(app)).click();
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
      await app.addAccount('Google');
      assert.equal((await waits(app)).searchParams.get('client_id'), client);
      await app.button('Annulla accesso', signIn(app)).click();
      await signIn(app).waitFor({ state: 'hidden' });
    };
    await save('un-altro.apps.googleusercontent.com', 'un-altro-segreto');
    await save(CLIENT.id, CLIENT.secret);
  }],
  ['«Nascondi» lascia andare avanti l’accesso, «Mostra avanzamento accesso» lo riapre', async (app) => {
    await app.addAccount('Google');
    await waits(app);
    await app.button('Nascondi', signIn(app)).click();
    await signIn(app).waitFor({ state: 'hidden' });
    await app.button('Mostra avanzamento accesso').click();
    await signIn(app).waitFor();
    await app.approve(ME, MAIL);
    await until('the account is back', async () => (await accounts(app)).includes(ME), { timeout: 60000 });
    await signIn(app).waitFor({ state: 'hidden' });
    await app.folder('Posta in arrivo');
    await app.row('Benvenuta in studio').first().waitFor({ timeout: 60000 });
  }],
  ['Annullare l’accesso dalla finestra lascia le cose come sono', async (app) => {
    await app.addAccount('Google');
    await waits(app);
    await app.button('Annulla accesso').click();
    await signIn(app).waitFor({ state: 'hidden' });
    await until('the program waits no more', async () => await app.invoke('google_sign_in_page') === null);
    assert.deepEqual(await accounts(app), [ME]);
  }],
  ['Un rifiuto sulla pagina di Google si legge, si apre la guida e si può riprovare', async (app) => {
    await app.addAccount('Google');
    await app.approve(OTHER, { deny: true });
    await app.button('Come attivare l\'accesso Google', signIn(app)).click();
    await app.button('Chiudi', guide(app)).last().click();
    await app.addAccount('Google');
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
    // The refusal is said in the window, that keeps what was typed.
    await withPassword(app).getByText(/Google ha rifiutato questo indirizzo e questa password/).waitFor();
    assert.deepEqual(await accounts(app), [ME]);
    // As Google shows it: in four groups.
    await appPassword(app, 'Studio', OTHER, 'abcd efgh ijkl mnop');
    await until('two accounts', async () => (await accounts(app)).length === 2);
    await withPassword(app).waitFor({ state: 'hidden' });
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
    // The alert of the page alone says it: the account's worker adds no notice of its own for the same failure.
    await app.button(/^Chiudi la notifica: Sincronizzazione non completata: .*Ricollega questa casella/).waitFor();
    // Asked for sooner than a status goes away by itself (10 s): a second one would pass unseen.
    await until('one notice for the ended access', async () => (await app.button(/^Chiudi la notifica: Sincronizzazione non completata/).count()) === 1, { timeout: 5000 });
    arrives(app, 'Dopo il nuovo accesso');
    await again.click();
    // A previous full grant is still valid. The inbox tests also exercise IDLE as a signal for the History API.
    const page = await app.approve(ME, { grant: (scopes) => [...MAIL.grant(scopes), 'https://mail.google.com/'] });
    assert.equal(page.searchParams.get('login_hint'), ME);
    assert.equal(page.searchParams.get('prompt'), 'consent');
    await again.waitFor({ state: 'hidden', timeout: 60000 });
    await app.folder('Posta in arrivo');
    await app.row('Dopo il nuovo accesso').waitFor({ timeout: 60000 });
    await app.button(/^Chiudi la notifica: Sincronizzazione non completata/).first().waitFor({ state: 'hidden' });
  }],
  ['Con una password per le app revocata «Ricollega» chiede quella nuova, e la posta torna subito', async (app) => {
    const password = app.google.passwords.get(OTHER);
    const again = app.button(`Ricollega ${OTHER}`);
    app.google.passwords.set(OTHER, 'cambiata altrove');
    try {
      await app.section('Account');
      await app.button('Sincronizza posta').click();
      await again.waitFor({ timeout: 60000 });
    } finally { app.google.passwords.set(OTHER, password); }
    app.google.mailbox(OTHER).add(compose({ from: BRUNO, to: OTHER, subject: 'Con la password nuova', body: 'Di nuovo qui.' }));
    await app.button(/^Chiudi la notifica: Sincronizzazione non completata: .*Ricollega questa casella/).waitFor();
    assert.match(await app.button('Sincronizza posta').getAttribute('title') ?? '', /Google ha rifiutato/);
    await again.click();
    const box = app.page.getByRole('dialog', { name: `Ricollega ${OTHER}` });
    assert.equal(await box.getByLabel(/^Email/).inputValue(), OTHER);
    assert.ok(await box.getByLabel(/^Email/).isDisabled());
    const field = box.getByLabel(/^Password per le app/);
    await until('the open dialog gives the password field focus', () => field.evaluate((input) => input === document.activeElement));
    assert.equal(await field.inputValue(), '');
    await field.fill(password);
    await app.button('Collega account', box).click();
    await box.waitFor({ state: 'hidden' });
    await again.waitFor({ state: 'hidden', timeout: 60000 });
    await app.folder('Posta in arrivo');
    await app.row('Con la password nuova').waitFor({ timeout: 60000 });
    await app.button(/^Chiudi la notifica: Sincronizzazione non completata/).first().waitFor({ state: 'hidden' });
    assert.ok(!app.session.consoleProblems.some((line) => line.includes('showing notices one at a time')), 'the notification column stayed healthy');
  }],
  ['Una sincronizzazione non riuscita si legge, l’avviso si chiude e «Riprova» porta la posta', async (app) => {
    const failed = app.page.getByText('Sincronizzazione non riuscita', { exact: true });
    const fail = () => answering(app, 'sync_mail', { code: 'mail', message: 'Prova di errore' }, async () => {
      await app.button('Sincronizza posta').click();
      await failed.waitFor();
    }, { error: true });
    await fail();
    const notice = app.button(/^Chiudi la notifica: .*Prova di errore/);
    await notice.click();
    await notice.waitFor({ state: 'hidden' });
    await silently(app, async () => {
      arrives(app, 'Con «Riprova»');
      // The mailboxes connected again above take up their watch within a minute: that pass clears the failure.
      if (!(await failed.isVisible())) await fail();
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
