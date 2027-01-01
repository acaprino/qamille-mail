import { denied, sessions } from './admin-api.mjs';
import { confirmAction, enter, nav } from './admin.mjs';

const user = page => page.locator('tr[data-user=campione]');
const limit = page => page.locator('.max-editor input');
const action = (page, name) => page.locator('.row-actions button').filter({ hasText: name });
const install = page => page.locator('tr[data-model=locale]').getByRole('button', { name: 'Installa' });
const defaults = page => page.getByText('Massimo di dispositivi: 2 (predefinito).', { exact: true });

async function manage(page) {
  await enter(page);
  await user(page).getByRole('button', { name: 'Gestisci' }).click();
  await page.getByText('Portatile di prova', { exact: true }).waitFor();
}

async function edit(page, value) {
  await action(page, 'Massimo di dispositivi').click();
  await limit(page).fill(value);
}

async function models(page, free, installed = false) {
  const { models } = sessions.get(page);
  models.host.available_disk_bytes = free;
  models.models.push({ id: 'locale', kind: 'llm', state: installed ? 'ready' : 'missing',
    llm: { name: 'Esempio', disk_required_bytes: 4096, ram_required_mb: 256, license: 'Test', pinned: true } });
  await enter(page);
  await nav(page, installed ? 'llm' : 'models').click();
}

export default function adminActions(Stop) {
  function writes(page, count) {
    if (sessions.get(page).writes !== count) throw new Stop('ADMIN_WRITE_COUNT');
  }
  const confirm = (page, button) => confirmAction(page, button, Stop);
  async function disconnected(page, count) {
    await page.getByText('Nessun dispositivo attivo.').waitFor();
    await user(page).getByText('0 di 2', { exact: true }).waitFor();
    await page.locator('#error').waitFor({ state: 'hidden' });
    writes(page, count);
  }

  return [
    ['attivo "Vai al contenuto" da tastiera dopo l\'accesso', async ({ page }) => {
      await enter(page);
      await page.getByRole('link', { name: 'Vai al contenuto' }).press('Enter');
    }],
    ['il focus raggiunge il contenuto principale', ({ page }) => page.locator('#content:focus').waitFor()],
    [/^modifico il limite e uso "(Esc|Annulla)"$/, async ({ page }, cancel) => {
      await manage(page);
      await edit(page, '8');
      if (cancel === 'Esc') await limit(page).press('Escape');
      else await action(page, 'Annulla').click();
    }],
    ['rimane il limite iniziale senza inviare modifiche', async ({ page }) => {
      await defaults(page).waitFor();
      await limit(page).waitFor({ state: 'hidden' });
      await user(page).locator('button:focus').waitFor();
      writes(page, 0);
    }],
    [/^inserisco il limite non valido "([^"]+)" e provo a salvare$/, async ({ page }, value) => {
      await manage(page);
      await edit(page, value);
      await action(page, 'Salva').click();
    }],
    ['il campo resta invalido e nessuna modifica parte', async ({ page }) => {
      await page.locator('.max-editor input:invalid').waitFor();
      writes(page, 0);
    }],
    ['scrivo "0" e premo Invio', async ({ page }) => {
      await limit(page).fill('0');
      await limit(page).press('Enter');
    }],
    ["l'utente non ha più un limite", async ({ page }) => {
      await page.getByText('Massimo di dispositivi: senza limite.').waitFor();
      writes(page, 1);
    }],
    ['ripristino il massimo predefinito', async ({ page }) => {
      await action(page, 'Massimo di dispositivi').click();
      if (await limit(page).inputValue() !== '0') throw new Stop('ADMIN_LIMIT_LOST');
      await action(page, 'Predefinito').click();
    }],
    ['il limite torna a due dopo due sole modifiche', async ({ page }) => {
      await defaults(page).waitFor();
      await user(page).getByText('1 di 2', { exact: true }).waitFor();
      writes(page, 2);
    }],
    ["confermo la disattivazione dell'utente", async ({ page }) => {
      await manage(page);
      await confirm(page, action(page, 'Disattiva'));
    }],
    ['la riga è disattivata e il dispositivo è disconnesso', async ({ page }) => {
      await user(page).getByText('Disattivato', { exact: true }).waitFor();
      await disconnected(page, 1);
    }],
    ["riattivo l'utente", ({ page }) => action(page, 'Riattiva').click()],
    ['la riga torna attiva senza ripristinare il dispositivo', async ({ page }) => {
      await user(page).getByText('Attivo', { exact: true }).waitFor();
      await disconnected(page, 2);
    }],
    ['il primo tentativo di revoca fallisce', async ({ page }) => {
      await manage(page);
      sessions.get(page).rejectWrite = true;
      await confirm(page, page.locator('.devices button'));
    }],
    ["il dispositivo resta visibile con l'errore", async ({ page }) => {
      await page.locator('#error').filter({ hasText: denied }).waitFor();
      await page.locator('.devices strong').filter({ hasText: 'Portatile di prova' }).waitFor();
      writes(page, 1);
    }],
    ['confermo di nuovo la revoca', ({ page }) => confirm(page, page.locator('.devices button'))],
    ['la riga aggiornata ha zero dispositivi e nessun errore', ({ page }) => disconnected(page, 2)],
    ['confermo la reimpostazione della password', async ({ page }) => {
      await manage(page);
      await confirm(page, action(page, 'Reimposta password'));
    }],
    ['vedo la credenziale provvisoria e un altro reset è disabilitato', async ({ page }) => {
      await page.locator('#secret-value').filter({ hasText: 'solo-simulazione' }).waitFor();
      await user(page).getByText('Password provvisoria').waitFor();
      if (await action(page, 'Reimposta password').isEnabled()) throw new Stop('ADMIN_DUPLICATE_RESET');
    }],
    ['uso Copia con gli appunti non disponibili', async ({ page }) => {
      await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); });
      await page.locator('#secret-copy').click();
    }],
    ['il testo viene selezionato e il pulsante suggerisce Ctrl+C', async ({ page }) => {
      await page.locator('#secret-copy').filter({ hasText: 'copia con Ctrl+C' }).waitFor();
      if (!await page.locator('#secret-value').evaluate(node => window.getSelection()?.toString() === node.textContent)) {
        throw new Stop('ADMIN_COPY_FALLBACK');
      }
    }],
    ['chiudo la credenziale e aggiorno gli utenti', async ({ page }) => {
      await page.locator('#secret-close').click();
      await page.locator('#refresh').click();
      await page.locator('#refresh:not([aria-busy])').waitFor();
    }],
    ['la credenziale resta vuota e i dispositivi sono disconnessi', async ({ page }) => {
      await disconnected(page, 1);
      if (await page.locator('#secret-value').textContent() || await page.locator('#secret-box').isVisible() ||
          !await action(page, 'Reimposta password').isEnabled()) throw new Stop('ADMIN_RESET_DISCLOSURE');
    }],
    ['tengo premuto Invio su Cancella oltre la soglia di conferma', async ({ page }) => {
      await manage(page);
      await action(page, 'Cancella').focus();
      await page.keyboard.down('Enter');
      await page.locator('.row-actions .confirm').waitFor();
      await page.clock.fastForward(600);
      await page.keyboard.down('Enter');
    }],
    ['la conferma è ancora aperta e nessuna modifica parte', async ({ page }) => {
      await page.locator('.row-actions .confirm:focus').waitFor();
      writes(page, 0);
    }],
    ['rilascio e confermo la cancellazione', async ({ page }) => {
      await page.keyboard.up('Enter');
      await page.keyboard.press('Enter');
    }],
    ['la tabella degli utenti è vuota dopo una sola richiesta', async ({ page }) => {
      await page.locator('#empty').waitFor();
      if (await user(page).count()) throw new Stop('ADMIN_USER_NOT_REMOVED');
      writes(page, 1);
    }],
    ['apro Modelli con spazio insufficiente', ({ page }) => models(page, 4095)],
    ['la riga spiega perché non posso installare', async ({ page }) => {
      await page.locator('tr[data-model=locale]').getByText('Spazio su disco insufficiente').waitFor();
      writes(page, 0);
    }],
    ["fallisce l'installazione del modello locale", async ({ page }) => {
      await models(page, 4096);
      sessions.get(page).rejectWrite = true;
      await install(page).click();
    }],
    ['posso riprovare dalla riga del modello', async ({ page }) => {
      await page.locator('#models-error').filter({ hasText: denied }).waitFor();
      if (!await install(page).isEnabled()) throw new Stop('ADMIN_INSTALL_DISABLED');
      writes(page, 1);
    }],
    ["riprovo l'installazione", ({ page }) => install(page).click()],
    ['il modello risulta pronto senza errori', async ({ page }) => {
      await page.locator('tr[data-model=locale]').getByText('Pronto', { exact: true }).waitFor();
      await page.locator('#models-error').waitFor({ state: 'hidden' });
      writes(page, 2);
    }],
    ['confermo la rimozione del modello', ({ page }) => confirm(page, page.locator('tr[data-model=locale] .guarded'))],
    ["il modello torna disponibile per l'installazione dopo tre richieste", async ({ page }) => {
      await install(page).waitFor();
      if (!await install(page).isEnabled()) throw new Stop('ADMIN_NOT_INSTALLABLE');
      writes(page, 3);
    }],
    ['seleziono un modello locale e applico il limite giornaliero', async ({ page }) => {
      await models(page, 4096, true);
      await page.locator('input[name=llm-provider][value=none]').check();
      await page.locator('#llm-builtin-model').waitFor({ state: 'hidden' });
      await page.locator('input[name=llm-provider][value=builtin]').check();
      await page.locator('#llm-builtin-model').selectOption('locale');
      await page.locator('#llm-cap').fill('35');
      await page.locator('#llm-save').click();
    }],
    ['il modello locale è attivo con il limite scelto', async ({ page }) => {
      await page.locator('#llm-now').filter({ hasText: 'Modello locale locale.' }).waitFor();
      if (await page.locator('#llm-cap').inputValue() !== '35') throw new Stop('ADMIN_CAP_LOST');
      writes(page, 1);
    }],
    ['confermo il ripristino della configurazione del server', ({ page }) => confirm(page, page.locator('#llm-reset'))],
    ['modello e limite tornano ai valori del server', async ({ page }) => {
      await page.locator('#llm-now').filter({ hasText: 'Nessun assistente.' }).waitFor();
      if (await page.locator('#llm-cap').inputValue() !== '0') throw new Stop('ADMIN_CAP_STALE');
      writes(page, 2);
    }],
    ['il trasferimento del modello locale si interrompe durante lo scaricamento', async ({ page }) => {
      await models(page, 4096);
      sessions.get(page).interrupt = true;
      await install(page).click();
    }],
    ['la riga segnala una pausa al 35% e il prossimo tentativo automatico', async ({ page }) => {
      const row = page.locator('tr[data-model=locale]');
      await row.getByText('Trasferimento interrotto').waitFor();
      await row.getByText('In attesa del prossimo tentativo automatico.').waitFor();
      await row.locator('progress[value="35"]').waitFor();
      if (await install(page).isVisible()) throw new Stop('ADMIN_DUPLICATE_INSTALL');
      writes(page, 1);
    }],
    ['il server di prova completa il trasferimento', async ({ page }) => {
      Object.assign(sessions.get(page).models.models[0], { state: 'ready', error: null, percent: 100 });
      await page.clock.fastForward(2000);
    }],
    ['la pagina si aggiorna senza un secondo comando di installazione', async ({ page }) => {
      const row = page.locator('tr[data-model=locale]');
      await row.getByText('Pronto', { exact: true }).waitFor();
      if (await row.locator('progress').count() || await row.getByText('Trasferimento interrotto').count()) {
        throw new Stop('ADMIN_STALE_PROGRESS');
      }
      writes(page, 1);
    }],
  ];
}
