import { denied, error, exampleModel, exampleURL, open, sessions } from './admin-api.mjs';

const parameters = {
  llm: { allowed: 'primo, secondo', cap: '175' },
  embedding: { dimensions: '512', 'query-template': 'cerca {text}', 'document-template': '{title} {text}' },
  transcription: {},
};
const modelField = (page, service) => page.locator('#' + service + '-model');
const keyField = (page, service) => page.locator('#' + service + '-key');

export async function confirmAction(page, button, Stop) {
  const sent = sessions.get(page).writes;
  await button.click();
  await button.and(page.locator('.confirm')).waitFor();
  await page.clock.fastForward(600);
  if (sessions.get(page).writes !== sent) throw new Stop('ADMIN_UNCONFIRMED_WRITE');
  await button.click();
}

async function save(page, service, Stop) {
  const button = page.locator('#' + service + '-save');
  if (service === 'embedding') await confirmAction(page, button, Stop);
  else await button.click();
}

export const nav = (page, name) => page.locator('[data-view="' + name + '"]');
export async function enter(page, valid = true) {
  await page.locator('#key-input').fill(valid ? sessions.get(page).key : 'rifiutata');
  await page.locator('#key-submit').click();
  await page.locator('#key-submit:not([aria-busy])').waitFor({ state: 'attached' });
  if (valid) await page.locator('#shell').waitFor();
}
async function locked(page, Stop) {
  await page.locator('#key-input').waitFor();
  await page.locator('#shell').waitFor({ state: 'hidden' });
  if (await page.locator('#key-input').inputValue() || await page.locator('#users-body tr').count()) {
    throw new Stop('ADMIN_STALE_SESSION');
  }
}
async function current(page, view, title, Stop) {
  await page.locator('#' + view + '-section.current').getByRole('heading', { name: title, exact: true, level: 1 }).waitFor();
  if (await nav(page, view).getAttribute('aria-current') !== 'page' ||
      await page.locator('[data-view][aria-current]').count() !== 1 ||
      await page.locator('.view:visible').count() !== 1) throw new Stop('ADMIN_NAVIGATION');
}

export default function adminSteps(Stop) {
  return [
    ['il pannello bloccato con un solo utente fittizio', async ({ page }) => {
      await open(page);
      await locked(page, Stop);
    }],
    [/^accedo e seleziono la sezione "(users|llm|models|embedding|transcription)"$/, async ({ page }, view) => {
      await enter(page);
      if (view === 'users') await nav(page, 'models').click();
      await nav(page, view).click();
    }],
    [/^soltanto "(users|llm|models|embedding|transcription)" è corrente con il titolo "([^"]+)"$/,
      ({ page }, view, title) => current(page, view, title, Stop)],
    ["l'uscita nasconde il pannello e svuota il campo chiave", async ({ page }) => {
      await page.locator('#lock').click();
      await locked(page, Stop);
    }],
    ['la prima autenticazione viene rifiutata', ({ page }) => enter(page, false)],
    ['vedo il rifiuto senza accesso né chiave residua', async ({ page }) => {
      await page.locator('#key-error').filter({ hasText: 'La chiave non è valida' }).waitFor();
      await locked(page, Stop);
    }],
    ["ripeto l'accesso con la chiave di prova", ({ page }) => enter(page)],
    ['vedo un solo utente nel pannello', async ({ page }) => {
      await page.locator('#users-body tr[data-user=campione]').waitFor();
      if (await page.locator('#users-body tr[data-user]').count() !== 1) throw new Stop('ADMIN_USER_COUNT');
    }],
    ['accedo a un server che non offre la trascrizione', async ({ page }) => {
      sessions.get(page).absent = 'transcription';
      await enter(page);
    }],
    ['posso aprire Modelli ma la voce Trascrizione è assente', async ({ page }) => {
      await nav(page, 'models').click();
      await current(page, 'models', 'Modelli', Stop);
      if (await nav(page, 'transcription').isVisible()) throw new Stop('ADMIN_MISSING_SERVICE');
    }],
    ['la prima lettura dei modelli fallisce', async ({ page }) => {
      sessions.get(page).broken = 'models';
      await enter(page);
      await nav(page, 'models').click();
    }],
    ['vedo il guasto e posso aggiornare Modelli senza uscire', async ({ page }) => {
      await page.locator('#models-error').filter({ hasText: error }).waitFor();
      await page.locator('#models-refresh').click();
    }],
    ["i dati del server sostituiscono l'errore", async ({ page }) => {
      await page.locator('#models-host').filter({ hasText: 'Memoria libera' }).waitFor();
      await page.locator('#models-error').waitFor({ state: 'hidden' });
    }],
    ['esco durante un aggiornamento degli utenti', async ({ page }) => {
      await enter(page);
      const pending = sessions.get(page).pending = Promise.withResolvers();
      await page.locator('#refresh').click();
      const route = await pending.promise;
      await page.locator('#lock').click();
      await route.fulfill({ json: { users: [{ id: 'late', username: 'ritardo' }], default_max_devices: 1 } });
    }],
    ['la risposta in ritardo lascia la sessione chiusa', async ({ page }) => {
      await page.locator('#refresh:not([aria-busy])').waitFor({ state: 'attached' });
      await locked(page, Stop);
    }],
    ['premo Cancella una volta e poi Esc', async ({ page }) => {
      await enter(page);
      await page.getByRole('button', { name: 'Gestisci', exact: true }).click();
      await page.locator('.row-actions .guarded.danger').filter({ hasText: 'Cancella' }).click();
      await page.locator('.row-actions .confirm').waitFor();
      await page.keyboard.press('Escape');
    }],
    ['la conferma sparisce senza richieste di modifica', async ({ page }) => {
      await page.locator('.row-actions .confirm').waitFor({ state: 'hidden' });
      if (sessions.get(page).writes) throw new Stop('ADMIN_WRITE_ON_CANCEL');
    }],
    ['compilo il nuovo utente e annullo', async ({ page }) => {
      await enter(page);
      await page.locator('#new-user-toggle').click();
      await page.locator('#new-username').fill('prova');
      await page.locator('#new-user-cancel').click();
    }],
    ['il modulo chiuso e riaperto è vuoto senza richieste di modifica', async ({ page }) => {
      await page.locator('#new-user-form').waitFor({ state: 'hidden' });
      await page.locator('#new-user-toggle').click();
      if (await page.locator('#new-username').inputValue() || sessions.get(page).writes) throw new Stop('ADMIN_NEW_USER_CANCEL');
    }],
    ['la prima creazione con email e limite di tre dispositivi viene rifiutata', async ({ page }) => {
      await enter(page);
      await page.locator('#new-user-toggle').click();
      await page.locator('#new-username').fill('prova');
      await page.locator('#new-email').fill('prova@example.invalid');
      await page.locator('#new-max').fill('3');
      sessions.get(page).rejectWrite = true;
      await page.locator('#new-user-submit').click();
    }],
    ['il modulo conserva nome, email e limite e la lista rimane invariata', async ({ page }) => {
      await page.locator('#error').filter({ hasText: denied }).waitFor();
      if (await page.locator('#new-username').inputValue() !== 'prova' ||
          await page.locator('#new-email').inputValue() !== 'prova@example.invalid' ||
          await page.locator('#new-max').inputValue() !== '3' ||
          await page.locator('tr[data-user]').count() !== 1) throw new Stop('ADMIN_LOST_INPUT');
    }],
    ['invio di nuovo il modulo e chiudo la credenziale provvisoria', async ({ page }) => {
      await page.locator('#new-user-submit').click();
      await page.locator('#secret-value').filter({ hasText: 'solo-simulazione' }).waitFor();
      await page.locator('#secret-close').click();
    }],
    ['la credenziale sparisce e il nuovo utente compare una sola volta con email e limite dopo Aggiorna', async ({ page }) => {
      await page.locator('#secret-box').waitFor({ state: 'hidden' });
      await page.locator('#refresh').click();
      await page.locator('#refresh:not([aria-busy])').waitFor();
      const created = page.locator('tr[data-user=prova]');
      await created.getByText('prova@example.invalid', { exact: true }).waitFor();
      await created.getByText('0 di 3', { exact: true }).waitFor();
      if (await page.locator('#secret-value').textContent() || await page.locator('tr[data-user]').count() !== 2 ||
          sessions.get(page).writes !== 2) throw new Stop('ADMIN_USER_WRITE');
    }],
    [/^il primo salvataggio di "(llm|embedding|transcription)" viene rifiutato$/, async ({ page }, service) => {
      await enter(page);
      await nav(page, service).click();
      await page.locator('input[name="' + service + '-provider"][value=openai-compatible]').check();
      await page.locator('#' + service + '-base-url').fill(exampleURL);
      await modelField(page, service).fill(exampleModel);
      await keyField(page, service).fill('campione');
      for (const [field, value] of Object.entries(parameters[service])) {
        await page.locator('#' + service + '-' + field).fill(value);
      }
      sessions.get(page).rejectWrite = true;
      await save(page, service, Stop);
    }],
    [/^il modulo di "(llm|embedding|transcription)" conserva modello e chiave per riprovare$/, async ({ page }, service) => {
      await page.locator('#' + service + '-error').filter({ hasText: denied }).waitFor();
      if (await modelField(page, service).inputValue() !== exampleModel ||
          await keyField(page, service).inputValue() !== 'campione') throw new Stop('ADMIN_LOST_SETTINGS');
    }],
    [/^confermo di nuovo il modello di "(llm|embedding|transcription)"$/, async ({ page }, service) => {
      await save(page, service, Stop);
      await page.locator('#' + service + '-status').filter({ hasText: /applicat/ }).waitFor();
    }],
    [/^in "(llm|embedding|transcription)" il modello resta dopo Aggiorna e il campo chiave si svuota$/, async ({ page }, service) => {
      if (await keyField(page, service).inputValue() || sessions.get(page).writes !== 2) throw new Stop('ADMIN_SAVE_EFFECT');
      await modelField(page, service).fill('non-salvato');
      await page.locator('#' + service + '-refresh').click();
      await page.waitForFunction(([name, expected]) => document.getElementById(name + '-model').value === expected, [service, exampleModel]);
      if (await keyField(page, service).inputValue()) throw new Stop('ADMIN_KEY_ECHO');
    }],
    [/^tolgo la chiave salvata di "(llm|embedding|transcription)"$/, async ({ page }, service) => {
      await page.locator('#' + service + '-key-remove').check();
      await page.locator('#' + service + '-save').click();
      await page.locator('#' + service + '-key-hint').filter({ hasText: 'Nessuna chiave' }).waitFor();
      await page.locator('#' + service + '-refresh').click();
      await page.locator('#' + service + '-refresh:not([aria-busy])').waitFor();
    }],
    [/^in "(llm|embedding|transcription)" la chiave risulta assente e i parametri restano salvati$/, async ({ page }, service) => {
      if (sessions.get(page).writes !== 3 || await keyField(page, service).inputValue() ||
          await page.locator('#' + service + '-key-remove').isVisible() ||
          await modelField(page, service).inputValue() !== exampleModel) throw new Stop('ADMIN_KEY_NOT_REMOVED');
      for (const [field, value] of Object.entries(parameters[service])) {
        if (await page.locator('#' + service + '-' + field).inputValue() !== value) throw new Stop('ADMIN_PARAMETER_LOST');
      }
    }],
    [/^apro "(embedding|transcription)" con il modello esterno già attivo$/, async ({ page }, service) => {
      sessions.get(page).remoteService = service;
      await enter(page);
      await nav(page, service).click();
      await page.locator('#' + service + '-now').filter({ hasText: exampleModel }).waitFor();
    }],
    [/^scelgo il modello locale per "(embedding|transcription)"$/, async ({ page }, service) => {
      await page.locator('input[name="' + service + '-provider"][value=builtin]').check();
      await save(page, service, Stop);
    }],
    [/^il modello di "(embedding|transcription)" è applicato sul server di prova$/, async ({ page }, service) => {
      await page.locator('#' + service + '-status').filter({ hasText: 'applicato' }).waitFor();
      if (sessions.get(page).writes !== 1) throw new Stop('ADMIN_PROVIDER_WRITES');
    }],
    [/^aggiorno la configurazione di "(embedding|transcription)"$/, async ({ page }, service) => {
      await page.locator('#' + service + '-refresh').click();
      await page.locator('#' + service + '-refresh:not([aria-busy])').waitFor();
    }],
    [/^in "(embedding|transcription)" resta selezionato il modello locale$/, async ({ page }, service) => {
      await page.locator('input[name="' + service + '-provider"][value=builtin]:checked').waitFor();
      await page.locator('#' + service + '-now').filter({ hasText: 'sample' }).waitFor();
      if (await modelField(page, service).isVisible()) throw new Stop('ADMIN_REMOTE_FIELDS_VISIBLE');
    }],
  ];
}
