import { row } from '../setup.mjs';

const revision = 'Design review moved to 3 pm';
const search = page => page.getByRole('searchbox', { name: 'Cerca email' });
const composer = page => page.locator('.composer-panel');
const undo = page => page.locator('[data-toast-id^="undo:"]:not([inert])').getByRole('button', { name: 'Annulla', exact: true });

async function press(page, key) {
  const target = row(page, revision);
  await target.click();
  await page.getByRole('heading', { name: revision, level: 2 }).waitFor();
  await target.press(key);
}

export default function keys(Stop) {
  return [
    ['premo Ctrl+K e digito nre', async ({ page }) => {
      await page.keyboard.press('Control+k');
      await search(page).and(page.locator(':focus')).waitFor();
      await page.keyboard.type('nre');
    }],
    ['nre resta nella ricerca senza bozza né operazioni sulla posta', async ({ page }) => {
      if (await search(page).inputValue() !== 'nre' || await composer(page).count() ||
          await page.evaluate(() => window.__previewCalls.includes('queue_mail_action'))) throw new Stop('EDIT_SHORTCUT');
    }],
    ['apro la palette con Ctrl+Maiusc+K e premo Esc', async ({ page }) => {
      await page.keyboard.press('Control+Shift+k');
      const palette = page.getByRole('dialog', { name: 'Palette comandi' });
      await palette.getByRole('option', { name: 'Nuovo messaggio' }).waitFor();
      await page.keyboard.press('Escape');
      await palette.waitFor({ state: 'hidden' });
    }],
    ['ritrovo la proposta di lavoro senza un nuovo messaggio', async ({ page }) => {
      await page.getByRole('heading', { name: /^Q4 proposal:/, level: 2 }).waitFor();
      if (await composer(page).count()) throw new Stop('UNEXPECTED_DRAFT');
    }],
    ['seleziono la revisione e premo Freccia giù', ({ page }) => press(page, 'ArrowDown')],
    ['premo Freccia su dalla riga della cena', ({ page }) => row(page, 'Dinner on Saturday?').press('ArrowUp')],
    ['archivio la revisione con E', ({ page }) => press(page, 'e')],
    ['la revisione scompare e posso annullare', async ({ page }) => {
      await row(page, revision).waitFor({ state: 'hidden' });
      await undo(page).waitFor();
    }],
    ['premo Ctrl+Z', ({ page }) => page.keyboard.press('Control+z')],
    ['la revisione è nuovamente in elenco', async ({ page }) => {
      await row(page, revision).waitFor();
      await undo(page).waitFor({ state: 'hidden' });
    }],
    [/^premo (N|R) sulla revisione aperta$/, ({ page }, key) => press(page, key.toLowerCase())],
    [/^l'oggetto della bozza è "([^"]+)"$/, async ({ page }, subject) => {
      const field = composer(page).getByRole('textbox', { name: 'Oggetto' });
      await field.waitFor();
      if (await field.inputValue() !== (subject === 'vuoto' ? '' : subject)) throw new Stop('WRONG_DRAFT');
    }],
  ];
}
