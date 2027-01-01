// Only reminder.html sees this bridge. It has no shell, microphone or network access.
function sample(recording) {
  const view = {
    recording, locale: 'it-IT', time_zone: 'Europe/Rome', dark: false,
    chips: ['Riunione Alfa', ''].map((title, i) => ({
      title, key: String(i + 1), start: 1793698200, end: 1793700000, relative: { kind: 'now' },
    })),
  };
  window.__TAURI__ = {};
  window.isTauri = true;
  window.__joins = [];
  window.__TAURI_INTERNALS__ = {
    transformCallback: () => 1,
    invoke: async (command, args) => {
      if (command === 'plugin:event|listen') return 1;
      if (command === 'reminder_view') return structuredClone(view);
      if (command === 'reminder_join') {
        window.__joins.push([args.key, args.record]);
        if (args.record) throw new Error('Ingresso non riuscito');
      } else if (command !== 'reminder_dismiss') throw new Error('Unexpected reminder command');
      view.chips = view.chips.filter(c => c.key !== args.key);
      return structuredClone(view);
    },
  };
}

const chip = (page, id) => page.locator('[data-chip="' + id + '"]');
const button = (page, id, name) => chip(page, id).getByRole('button', { name, exact: true });
const join = page => button(page, 1, 'Entra').click();
const calls = page => page.evaluate(() => window.__joins);

export default function reminder(Stop) {
  return [
    [/^due promemoria con registrazione (libera|occupata)$/, async ({ page }, state) => {
      await page.clock.install({ time: new Date('2026-11-03T08:29:00Z') });
      await page.clock.pauseAt(new Date('2026-11-03T08:30:00Z'));
      await page.addInitScript(sample, state === 'occupata');
      await page.goto('/reminder.html');
      await chip(page, 2).waitFor();
    }],
    ['premo Entra nel primo appena appare', ({ page }) => join(page)],
    ['nessun comando parte nei primi 599 millisecondi', async ({ page }) => {
      await page.clock.runFor(599);
      await join(page);
      if ((await calls(page)).length || await page.locator('[data-chip]').count() !== 2) throw new Stop('EARLY_JOIN');
    }],
    ['premo di nuovo Entra a 600 millisecondi', async ({ page }) => {
      await page.clock.runFor(1);
      await join(page);
    }],
    ['parte un solo ingresso senza registrazione e rimane il secondo promemoria', async ({ page }) => {
      await chip(page, 1).waitFor({ state: 'hidden' });
      await chip(page, 2).waitFor();
      const list = await calls(page);
      if (list.length !== 1 || list[0][0] !== '1' || list[0][1] !== false) throw new Stop('WRONG_JOIN');
    }],
    ['leggo la riunione senza titolo', async ({ page }) => {
      await chip(page, 2).getByText('Riunione senza titolo', { exact: true }).waitFor();
    }],
    ['posso entrare ma non registrare di nuovo', async ({ page }) => {
      if (!await button(page, 2, 'Entra').isEnabled() || !await button(page, 2, 'Entra e registra').isDisabled()) {
        throw new Stop('RECORDING_LOCK');
      }
    }],
    ['premo Esc sul secondo promemoria', ({ page }) => button(page, 2, 'Chiudi').press('Escape')],
    ['resta soltanto il primo senza alcun ingresso', async ({ page }) => {
      await chip(page, 2).waitFor({ state: 'hidden' });
      await chip(page, 1).waitFor();
      if ((await calls(page)).length) throw new Stop('JOIN_ON_DISMISS');
    }],
    ['fallisce Entra e registra del secondo promemoria', async ({ page }) => {
      await page.clock.runFor(600);
      await button(page, 2, 'Entra e registra').click();
    }],
    ['il motivo sostituisce i pulsanti per sei secondi e il primo resta disponibile', async ({ page }) => {
      const error = chip(page, 2).getByText('Ingresso non riuscito');
      await error.waitFor();
      await page.clock.runFor(5999);
      if (!await error.isVisible() || await chip(page, 2).getByRole('button').count()) throw new Stop('REMINDER_RECOVERY');
      await page.clock.runFor(1);
      await chip(page, 2).waitFor({ state: 'hidden' });
      await button(page, 1, 'Entra').waitFor();
    }],
  ];
}
