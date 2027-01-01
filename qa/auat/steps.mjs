import { openSample, row } from './setup.mjs';
import adminActions from './parts/admin-actions.mjs';
import adminSteps from './parts/admin.mjs';
import filters from './parts/filters.mjs';
import keys from './parts/keys.mjs';
import mailSteps from './parts/mail.mjs';
import outcomes from './parts/outcomes.mjs';
import recipeSteps from './parts/recipes.mjs';
import reminder from './parts/reminder.mjs';
import { traced } from './parts/trace.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name, level) => page.getByRole('heading', { name, level, exact: true });

export default ({ Stop }) => traced([
  ...adminSteps(Stop), ...adminActions(Stop), ...filters(Stop), ...keys(Stop), ...mailSteps(Stop),
  ...outcomes(Stop), ...recipeSteps(Stop), ...reminder(Stop),
  ['il profilo Sample isolato di Qamille', ({ page }) => openSample(page, Stop)],
  ['apro il messaggio di revisione', ({ page }) => row(page, 'Design review moved to 3 pm').click()],
  ['il lettore mostra il messaggio di revisione', ({ page }) => heading(page, 'Design review moved to 3 pm', 2).waitFor()],
  ['passo al messaggio successivo', ({ page }) => button(page, 'Messaggio successivo').click()],
  ['il lettore mostra la cena di sabato', ({ page }) => heading(page, 'Dinner on Saturday?', 2).waitFor()],
  ['apro i dettagli dal menu del messaggio', async ({ page }) => {
    await button(page, 'Altre azioni sul messaggio').click();
    await page.getByRole('menuitem', { name: 'Dettagli del messaggio' }).click();
  }],
  ['posso richiudere i dettagli', ({ page }) => button(page, 'Chiudi dettagli').waitFor()],
  ['seleziono la casella Personal', async ({ page }) => {
    await page.getByRole('button', { name: /^Account · / }).click();
    await page.getByRole('menuitemradio', { name: /Personal/ }).click();
  }],
  ['resta la cena di sabato e scompare la proposta di lavoro', async ({ page }) => {
    await row(page, 'Dinner on Saturday?').waitFor();
    await row(page, 'Q4 proposal').waitFor({ state: 'hidden' });
  }],
  [/^apro dalla barra laterale la cartella "(Da fare|Posticipati|Posta in arrivo)"$/, ({ page }, name) =>
    page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: new RegExp('^' + name) }).click()],
  [/^il titolo della cartella è "(Da fare|Posticipati|Posta in arrivo)"$/, ({ page }, name) => heading(page, name, 1).waitFor()],
  ['la proposta di lavoro è nuovamente in elenco', ({ page }) => row(page, 'Q4 proposal').waitFor()],
  ['raggiungo la riga della proposta e premo Tab', async ({ page }) => {
    const proposal = row(page, 'Q4 proposal');
    const hasFocus = element => element === document.activeElement;
    await proposal.focus();
    if (!await proposal.evaluate(hasFocus)) throw new Stop('ROW_NOT_FOCUSED');
    await page.keyboard.press('Tab');
    if (await proposal.evaluate(hasFocus)) throw new Stop('FOCUS_TRAPPED');
  }],
  ['il focus è su un controllo visibile e la pagina non scorre in orizzontale', async ({ page }) => {
    const visible = await page.evaluate(() => {
      const current = document.activeElement;
      if (!current || current === document.body || !current.matches(':focus-visible')) return false;
      const rect = current.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
        rect.left < innerWidth && rect.top < innerHeight && document.documentElement.scrollWidth <= innerWidth;
    });
    if (!visible) throw new Stop('FOCUS_OR_VIEWPORT');
  }],
], Stop);
