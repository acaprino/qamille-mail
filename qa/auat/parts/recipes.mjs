import fs from 'node:fs';
import { row } from '../setup.mjs';
import { checkpoint } from './trace.mjs';

const agent = new URL('../../../docs/ux-flows/agente/', import.meta.url);

export async function recipes() {
  const folder = new URL('flussi/', agent);
  const files = fs.readdirSync(folder).filter(name => name.endsWith('.mjs')).sort();
  const modules = await Promise.all(files.map(name => import(new URL(name, folder))));
  return modules.flatMap(module => module.default);
}

// A few capture recipes end with a gesture. Check what it changed before counting the step.
async function outcome(page, id, index, before) {
  switch (id) {
    case 'finestra-aspetto-scuro':
      await page.locator(index ? 'html[data-scheme=light]' : 'html[data-scheme=dark]').waitFor();
      break;
    case 'posta-menu-riga':
    case 'posta-completare-archiviare': {
      const target = row(page, 'Photos from the trip');
      await target.waitFor({ state: 'hidden' });
      await page.clock.fastForward(15000);
      const folder = id === 'posta-menu-riga' ? /^Archivio/ : /^Cestino/;
      await page.getByRole('navigation', { name: 'Barra laterale' }).getByRole('button', { name: folder }).click();
      await target.waitFor();
      break;
    }
    case 'posta-viste':
      await page.getByRole('button', { name: 'Conversazioni', exact: true, pressed: true }).waitFor();
      break;
    case 'rubrica-sfogliare':
      await page.locator('[data-slot=sidebar]').getByRole('button', { name: 'Locale', exact: true })
        .and(page.locator('[aria-current],[data-active],[data-state=active]')).waitFor();
      break;
    case 'riunioni-leggere':
      await page.getByText(/2 risultati per «pricing»/).first().waitFor();
      break;
    case 'impostazioni-colori':
      await page.locator('html[data-density=large]').waitFor();
      break;
    case 'impostazioni-calcolo':
      await page.getByRole('heading', { name: 'Prima di collegarti' }).waitFor();
      break;
    case 'impostazioni-rubrica':
      await page.waitForFunction(old => {
        const labels = [...document.querySelectorAll('button[aria-label^="Sposta giù:"]')].map(b => b.ariaLabel);
        return old >= 0 && labels.indexOf('Sposta giù: Locale') === old + 1;
      }, before);
  }
}

export default function recipeSteps(Stop) {
  const runs = new WeakMap();
  return [
    [/^il percorso Sample "([a-z0-9-]+)" di UX-(\d{3})$/, async (s, id, number) => {
      if (!fs.existsSync(agent)) throw new Stop('BLOCKED_RECIPE_CHECKOUT_REQUIRED');
      const flow = (await recipes()).find(f => f.id === id);
      if (!flow || s.doing.split(' ')[0] !== 'GUI-' + number) throw new Stop('RECIPE_MISMATCH');
      const { options, prepare, finish, NOW } = await import(new URL('recipe.mjs', agent));
      const { page } = s;
      const { viewport, colorScheme, reducedMotion, timezoneId } = options(flow);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId });
      runs.set(page, { flow, finish, completed: 0 });
      await prepare(page, '/', NOW, flow.init, flow.initArg, flow.ready !== false);
    }],
    [/^completo (\d+) passaggio? della ricetta$/, async (s, count) => {
      const { page } = s;
      const run = runs.get(page);
      const { flow, finish } = run;
      if (flow.steps.length !== Number(count)) throw new Stop('RECIPE_COUNT_CHANGED');
      for (const [index, step] of flow.steps.entries()) {
        const before = flow.id === 'impostazioni-rubrica' && index === flow.steps.length - 1
          ? await page.locator('button[aria-label^="Sposta giù:"]').evaluateAll(buttons => buttons.findIndex(b => b.ariaLabel === 'Sposta giù: Locale'))
          : null;
        try {
          await step.run(page);
          await finish(page, step.keepPointer, 0);
          if (step.shot === 'completato') await row(page, 'Q4 proposal').waitFor({ state: 'hidden' });
          if (flow.id === 'finestra-aspetto-scuro' || index === flow.steps.length - 1) {
            await outcome(page, flow.id, index, before);
          }
          await checkpoint(s, index + 1);
          run.completed++;
        } catch (error) {
          if (error instanceof Stop) throw error;
          throw new Stop((error.name === 'TimeoutError' ? 'RECIPE_TIMEOUT_' : 'RECIPE_FAILED_') + (index + 1));
        }
      }
    }],
    ['supero i controlli Playwright del percorso senza errori della pagina', async ({ page }) => {
      const { completed, flow } = runs.get(page);
      if (!completed || completed !== flow.steps.length || !await page.locator('body').isVisible()) {
        throw new Stop('INCOMPLETE_RECIPE');
      }
      return { checkpoints: completed };
    }],
  ];
}
