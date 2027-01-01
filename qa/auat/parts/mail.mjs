import { openSample } from '../setup.mjs';

const button = (parent, name) => parent.getByRole('button', { name, exact: true });
const refused = 'Richiesta di prova rifiutata';
const fail = (page, command) => page.evaluate(([name, message]) => {
  window.__previewCommandFail = name ? { [name]: message } : {};
}, [command, refused]);
const calls = (page, cmd) => page.evaluate(name => window.__previewCalls.filter(c => c === name).length, cmd);
const sidebar = page => page.locator('[data-slot=sidebar]');
const section = (page, name) => button(sidebar(page), name).click();
const ruleError = page => page.locator('[data-slot=note]').filter({ hasText: refused });
const rules = page => page.getByRole('list', { name: 'Regole', exact: true });
const menu = (page, index) => button(page, 'Azioni per la regola ' + index).click();
const item = (page, name) => page.getByRole('menuitem', { name, exact: true });

async function create(page, word) {
  await button(page, 'Altre azioni sul messaggio').click();
  await item(page, 'Crea regola…').click();
  const dialog = page.getByRole('dialog', { name: 'Crea regola' });
  await dialog.getByLabel('Oggetto contiene').fill(word);
  await dialog.getByRole('combobox', { name: /^Azione/ }).click();
  await page.getByRole('option', { name: 'Archivia', exact: true }).click();
  await button(dialog, 'Salva regola').click();
  // Neither synthetic subject matches existing mail, so the editor closes without an apply step.
  await dialog.waitFor({ state: 'hidden' });
  await button(page, 'Altre azioni sul messaggio').waitFor();
}

async function order(page, first, second) {
  await rules(page).getByText(new RegExp('^1\\. .*' + first)).waitFor();
  await rules(page).getByText(new RegExp('^2\\. .*' + second)).waitFor();
}
async function move(page, down) {
  await menu(page, down ? 1 : 2);
  await item(page, down ? 'Sposta giù' : 'Sposta su').click();
}
async function remove(page, confirm) {
  await menu(page, 1);
  await item(page, 'Elimina…').click();
  await page.getByText('Eliminare la regola?', { exact: true }).waitFor();
  await page.getByText('I messaggi già cambiati restano come sono.').waitFor();
  await button(page, confirm ? 'Elimina' : 'Annulla').click();
  await page.getByText('Eliminare la regola?', { exact: true }).waitFor({ state: 'hidden' });
}
async function reopen(page) {
  await section(page, 'Ricerca');
  await rules(page).waitFor({ state: 'hidden' });
  await section(page, 'Regole');
  await rules(page).waitFor();
}

const history = page => page.getByRole('dialog', { name: 'Molta posta vecchia da leggere' });
const announce = (page, account_id, count) => page.evaluate(detail => {
  window.dispatchEvent(new CustomEvent('app-event', { detail }));
}, { kind: 'history-unread', account_id, count });
const mark = 'mark_old_unread_read';
async function queue(page) {
  await page.evaluate(() => {
    window.__previewCommandBarrier = {
      mark_old_unread_read: new Promise(resolve => { window.completeRead = resolve; }),
    };
  });
  await history(page).getByRole('button', { name: /^Segna come letti/ }).click();
  await announce(page, 2, 222);
}
const release = page => page.evaluate(() => { window.completeRead(); });
async function leaveSecond(page, Stop) {
  const dialog = history(page);
  await dialog.getByText(/alex\.home@example\.org.*222 messaggi/).waitFor();
  await button(dialog, 'Lascia così').click();
  await dialog.waitFor({ state: 'hidden' });
  if (await calls(page, mark) !== 1) throw new Stop('WRONG_READ_COUNT');
}

export default function mailSteps(Stop) {
  return [
    ['due regole distinte Alfa e Beta in questo ordine', async ({ page }) => {
      await create(page, 'Alfa');
      await create(page, 'Beta');
      await section(page, 'Impostazioni');
      await section(page, 'Regole');
      await order(page, 'Alfa', 'Beta');
    }],
    ['sposto Alfa sotto Beta e riapro le regole', async ({ page }) => {
      await move(page, true);
      await order(page, 'Beta', 'Alfa');
      await reopen(page);
    }],
    ['Beta è prima e Alfa seconda senza possibilità di superare i limiti', async ({ page }) => {
      await order(page, 'Beta', 'Alfa');
      for (const [index, name] of [[1, 'Sposta su'], [2, 'Sposta giù']]) {
        await menu(page, index);
        const option = item(page, name);
        await option.waitFor();
        if (!await option.isDisabled()) throw new Stop('RULE_BOUNDARY');
        await page.getByRole('menu', { name: 'Azioni per la regola ' + index }).press('Escape');
        await option.waitFor({ state: 'hidden' });
      }
    }],
    ['sposto Alfa sopra Beta', ({ page }) => move(page, false)],
    ['Alfa precede di nuovo Beta', ({ page }) => order(page, 'Alfa', 'Beta')],
    ['il riordino di Alfa viene rifiutato', async ({ page }) => {
      await fail(page, 'order_rules');
      await move(page, true);
    }],
    ['leggo il rifiuto e Alfa precede ancora Beta', async ({ page }) => {
      await ruleError(page).waitFor();
      await order(page, 'Alfa', 'Beta');
      await fail(page, null);
    }],
    ['riprovo lo stesso riordino', ({ page }) => move(page, true)],
    ['Beta precede Alfa e il rifiuto scompare', async ({ page }) => {
      await order(page, 'Beta', 'Alfa');
      await ruleError(page).waitFor({ state: 'hidden' });
    }],
    ['chiedo di eliminare Alfa e annullo', ({ page }) => remove(page, false)],
    ['entrambe le regole restano senza richieste di cancellazione', async ({ page }) => {
      await order(page, 'Alfa', 'Beta');
      if (await calls(page, 'delete_rule')) throw new Stop('RULE_DELETED_ON_CANCEL');
    }],
    ['il servizio rifiuta la cancellazione confermata di Alfa', async ({ page }) => {
      await fail(page, 'delete_rule');
      await remove(page, true);
    }],
    ['confermo la cancellazione di Alfa e riapro le regole', async ({ page }) => {
      await remove(page, true);
      await rules(page).getByText(/Alfa/).waitFor({ state: 'hidden' });
      await reopen(page);
    }],
    ['resta solo Beta e la posta precedente non è stata rielaborata', async ({ page }) => {
      await rules(page).getByText(/^1\. .*Beta/).waitFor();
      if (await rules(page).getByRole('button', { name: /^Azioni per la regola/ }).count() !== 1 ||
          !await calls(page, 'delete_rule') || await calls(page, 'apply_rule')) throw new Stop('RULE_DELETE_EFFECT');
    }],
    [/^le due caselle Sample con (modello assente|modello pronto|modello cambiato|totale sconosciuto)$/, async ({ page }, state) => {
      await page.addInitScript(mode => {
        if (mode === 'totale sconosciuto') window.__previewHistory = { state: 'running', total: 99 };
        if (mode === 'modello pronto' || mode === 'modello cambiato') {
          window.__previewServer = { connected: true, mismatch: mode === 'modello cambiato' };
        }
      }, state);
      await openSample(page, Stop);
    }],
    ['apro Ricerca nelle impostazioni', async ({ page }) => {
      await section(page, 'Impostazioni');
      await section(page, 'Ricerca');
    }],
    [/^vedo per (parola|significato) "([^"]+)" e "([^"]+)" con ([02]) barre$/, async ({ page }, index, work, home, bars) => {
      const label = 'Indice per ' + index;
      for (const [account, expected] of [['alex@studio-example.com', work], ['alex.home@example.org', home]]) {
        const heading = page.getByRole('heading', { name: account, exact: true });
        const group = heading.locator('xpath=ancestor::*[.//p[starts-with(normalize-space(), "Indice per parola")]][1]');
        await group.getByText(label + ' · ' + expected, { exact: true }).waitFor();
        const bar = group.getByRole('progressbar', { name: label, exact: true });
        if (bars === '2') await bar.and(page.locator('[aria-valuenow="100"]')).waitFor();
        else if (await bar.count()) throw new Stop('UNEXPECTED_INDEX_BAR');
      }
    }],
    ['un avviso per 101 messaggi vecchi della casella di lavoro', async ({ page }) => {
      await announce(page, 1, 101);
      await history(page).getByText(/alex@studio-example\.com.*101 messaggi/).waitFor();
    }],
    [/^premo subito (Enter|Space|Escape) senza spostare il focus$/, async ({ page }, key) => {
      await button(history(page), 'Lascia così').and(page.locator(':focus')).waitFor();
      await page.keyboard.press(key);
    }],
    ['la finestra si chiude senza segnare posta come letta', async ({ page }) => {
      await history(page).waitFor({ state: 'hidden' });
      if (await calls(page, mark)) throw new Stop('ACCIDENTAL_MARK_READ');
    }],
    ['confermo sulla casella di lavoro e arriva un avviso per la casella personale', ({ page }) => queue(page)],
    ['la prima richiesta rimane bloccata sui 101 messaggi', async ({ page }) => {
      await page.keyboard.press('Escape');
      await history(page).getByText(/101 messaggi/).waitFor();
      if (!await button(history(page), 'Lascia così').isDisabled()) throw new Stop('PROMPT_NOT_BUSY');
    }],
    ['la prima operazione termina', ({ page }) => release(page)],
    ['posso lasciare invariati i 222 messaggi personali senza una seconda operazione', ({ page }) => leaveSecond(page, Stop)],
    ['la prima operazione fallisce mentre la seconda è in coda', async ({ page }) => {
      await fail(page, mark);
      await queue(page);
      await release(page);
    }],
    ['leggo il motivo e posso lasciare invariati i 222 messaggi personali', async ({ page }) => {
      await page.getByText(refused, { exact: true }).first().waitFor();
      await leaveSecond(page, Stop);
    }],
  ];
}
