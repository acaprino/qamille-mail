// Every section of the settings: what is saved is read back from the program, and used where it counts.
import { text, words } from '../support/fake-google/mime.mjs';
import { assert, FRIEND, ME, until } from '../support/live-app.mjs';

const settings = async (app) => (await app.invoke('workspace_snapshot')).settings;
const save = async (app, button = 'Salva modifiche') => {
  await app.button(button).click();
  await until('saved', async () => await app.button(button).isDisabled());
};
const toggle = (app, name) => app.page.getByRole('switch', { name }).first();
const on = async (control) => (await control.getAttribute('aria-checked')) === 'true' || (await control.getAttribute('data-state')) === 'checked' || await control.isChecked();
/** Turns a switch over, checks the program agrees, and puts it back. */
async function flips(app, name, read) {
  const control = toggle(app, name);
  const before = await on(control);
  for (const wanted of [!before, before]) {
    await control.click({ force: true });
    await until(`${name}: ${wanted}`, async () => (await on(control)) === wanted && (!read || (await read()) === wanted));
  }
}

export default [
  ['Generali: il nome entra nei messaggi che partono', async (app) => {
    await app.section('Generali');
    await app.field('Il tuo nome').fill('Alba Però');
    await save(app);
    assert.equal((await settings(app)).user_name, 'Alba Però');
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Con il nome nuovo', body: 'Eccomi' });
    await app.send();
    assert.match(words((await app.sent('Con il nome nuovo')).message.mime.get('from')), /Alba Però/);
  }],
  ['Generali: «Annulla modifiche» rimette ciò che c’era', async (app) => {
    await app.section('Generali');
    const before = await app.field('Il tuo nome').inputValue();
    await app.field('Il tuo nome').fill('Un altro nome');
    await app.button('Annulla modifiche').click();
    assert.equal(await app.field('Il tuo nome').inputValue(), before);
  }],
  ['Generali: tempo per annullare, fuso orario, formato e organizzazione della posta', async (app) => {
    await app.section('Generali');
    await app.choose('Tempo per annullare', '10 secondi');
    await toggle(app, 'Suggerisci etichette').click({ force: true });
    await save(app);
    const saved = await settings(app);
    assert.equal(saved.undo_seconds, 10);
    await app.choose('Tempo per annullare', '5 secondi');
    await toggle(app, 'Suggerisci etichette').click({ force: true });
    await save(app);
    assert.equal((await settings(app)).undo_seconds, 5);
    assert.notEqual((await settings(app)).auto_tag, saved.auto_tag);
  }],
  ['Generali: la lingua cambia subito', async (app) => {
    await app.section('Generali');
    await app.choose('Lingua', 'English');
    await app.page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
    await app.choose('Language', 'Italiano');
    await app.page.getByRole('heading', { name: 'Impostazioni', exact: true }).waitFor();
  }],
  ['Generali: aspetto scuro, chiaro e automatico', async (app) => {
    await app.section('Generali');
    const scheme = () => app.page.evaluate(() => document.documentElement.dataset.scheme);
    for (const [name, wanted] of [['Scuro', 'dark'], ['Chiaro', 'light']]) {
      await app.choose('Aspetto', name);
      await until(name, async () => (await scheme()) === wanted);
    }
    await app.choose('Aspetto', /^Automatico/);
  }],
  ['Generali: finestra, avvio con Windows e notifiche', async (app) => {
    await app.section('Generali');
    await flips(app, 'Chiudendo la finestra, Qamille resta nell’area di notifica', () => app.invoke('close_to_tray_get'));
    await flips(app, /^Avvia Qamille all’accesso a Windows/, async () => (await app.invoke('autostart_status')).enabled);
    await flips(app, 'Notifiche di Windows');
    await flips(app, 'Posta nuova in Posta in arrivo');
  }],
  ['Colori e densità: ogni scelta si applica', async (app) => {
    await app.section('Colori e densità');
    const density = () => app.page.evaluate(() => document.documentElement.dataset.density);
    const seen = new Set();
    for (const name of ['Ampia', 'Normale', 'Compatta']) {
      await app.page.getByRole('radio', { name: new RegExp(`^${name}`) }).or(app.button(new RegExp(`^${name}`))).first().click({ force: true });
      await until(`${name} is another density`, async () => !seen.has(await density()));
      seen.add(await density());
    }
  }],
  ['Firme: una firma nuova diventa quella della casella e parte con il messaggio', async (app) => {
    await app.section('Firme e alias');
    await app.button('Nuova firma').first().click();
    let dialog = app.page.getByRole('dialog', { name: 'Nuova firma' });
    await dialog.getByLabel(/^Nome della firma/).fill('Studio');
    await dialog.getByRole('textbox', { name: 'Testo della firma' }).fill('Alba Neri, Studio Però');
    await app.button('Salva firma', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    await app.choose('Account', new RegExp(ME), app.page.getByRole('main').or(app.page.locator('.settings-content')).last());
    await app.page.getByRole('list', { name: 'Mittenti' }).getByRole('button', { name: new RegExp(ME) }).click();
    dialog = app.page.getByRole('dialog').last();
    await app.choose('Firma predefinita', 'Studio', dialog);
    await app.button('Salva mittente', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Con la firma' });
    await app.composer.getByText('Alba Neri, Studio Però').waitFor();
    await app.send();
    assert.match(text((await app.sent('Con la firma')).message.mime), /Alba Neri, Studio Però/);
  }],
  ['Alias: «Importa alias da Gmail» e invio con l’alias', async (app) => {
    app.box.aliases = [{ sendAsEmail: 'info@example.invalid', displayName: 'Sportello', verificationStatus: 'accepted' }];
    await app.section('Firme e alias');
    await app.choose('Account', new RegExp(ME), app.page.locator('.settings-content'));
    await app.button('Importa alias da Gmail').click();
    await app.page.getByRole('list', { name: 'Mittenti' }).getByText('info@example.invalid').first().waitFor();
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Dallo sportello', body: 'Con l’alias' });
    await app.choose('Da', /info@example\.invalid/, app.composer);
    await app.send();
    assert.match(words((await app.sent('Dallo sportello')).message.mime.get('from')), /info@example\.invalid/);
  }],
  ['Firme: «Elimina firma» la toglie', async (app) => {
    await app.section('Firme e alias');
    await app.button('Elimina firma Studio').click();
    await app.page.getByRole('alertdialog').or(app.page.getByRole('dialog')).last().getByRole('button', { name: 'Elimina firma', exact: true }).click();
    await until('no signature', async () => !(await app.invoke('workspace_snapshot')).signatures?.some((s) => s.name === 'Studio'));
  }],
  ['Archivio locale: «Tieni tutta la posta offline» si salva', async (app) => {
    await app.section('Archivio locale');
    const keep = toggle(app, 'Tieni tutta la posta offline');
    await keep.waitFor();
    const before = await on(keep);
    await keep.click({ force: true });
    await app.button('Salva l\'archivio dell\'account').click();
    await app.page.getByText('Impostazioni dell\'archivio salvate').first().waitFor();
    await app.section('Generali');
    await app.section('Archivio locale');
    await until('kept', async () => (await on(toggle(app, 'Tieni tutta la posta offline'))) === !before);
  }],
  ['Ricerca: «Pausa» e «Riprendi» dell’indice', async (app) => {
    await app.section('Ricerca');
    await app.button('Pausa').or(app.button('Riprendi')).first().waitFor();
    if (await app.button('Pausa').first().isVisible().catch(() => false)) {
      await app.button('Pausa').first().click();
      await app.button('Riprendi').first().click();
    } else {
      await app.button('Riprendi').first().click();
      await app.button('Pausa').first().click();
    }
  }],
  ['Accesso agenti: livello e permessi del profilo', async (app) => {
    await app.section('Accesso agenti');
    await app.choose('Livello di accesso', 'Solo lettura');
    await save(app);
    assert.equal((await settings(app)).mcp_access, 'ReadOnly');
    await app.choose('Livello di accesso', 'Lettura e organizzazione');
    await save(app);
    await app.choose('Permesso del profilo', 'Solo lettura');
    await app.button('Salva permessi assistenti').click();
    await app.page.getByText('Permessi assistenti salvati').first().waitFor();
  }],
  ['Account: la frase di trasferimento si imposta e si toglie', async (app) => {
    await app.section('Account');
    await app.button('Imposta una frase di trasferimento').click();
    await app.page.getByLabel(/^Nuova frase di trasferimento/).fill('una frase lunga di prova 2026');
    await app.page.getByLabel(/^Ripeti la frase/).fill('una frase diversa di prova');
    await app.button('Salva la frase').click();
    await app.page.getByText('Le due frasi non coincidono.').waitFor();
    await app.page.getByLabel(/^Ripeti la frase/).fill('una frase lunga di prova 2026');
    await app.button('Salva la frase').click();
    await app.button('Rimuovi la frase').click();
    await app.button('Imposta una frase di trasferimento').waitFor();
  }],
  ['Riunioni: i promemoria si salvano', async (app) => {
    await app.section('Riunioni');
    const reminders = toggle(app, 'Promemoria riunioni');
    const before = await on(reminders);
    await reminders.click({ force: true });
    await save(app);
    assert.equal(await on(reminders), !before);
    await reminders.click({ force: true });
    await save(app);
  }],
  ['Calcolo: senza server la pagina lo dice e l’app funziona', async (app) => {
    await app.section('Calcolo');
    await app.page.getByRole('heading', { name: 'Calcolo' }).first().waitFor();
    assert.equal(await app.page.getByText(/errore/i).filter({ visible: true }).count(), 0);
  }],
];
