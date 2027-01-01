import assert from 'node:assert/strict';
import { row } from '../setup.mjs';

const roles = {
  'il titolo': 'heading', 'il pulsante': 'button', 'il menu': 'menu', 'la lista': 'list',
  'la pagina': 'main', 'la regione': 'region', 'la finestra': 'dialog', 'il campo': 'textbox', 'la voce': 'option', 'la scheda': 'tab',
};
const states = {
  'il tema chiaro': page => page.locator('html[data-scheme=light]'),
  'il pannello delle attività': page => page.locator('#activity-panel'),
  'la densità ampia': page => page.locator('html[data-density=large]'),
  'la rubrica locale attiva': page => page.locator('[data-slot=sidebar] [aria-current=page]').filter({ hasText: 'Locale' }),
  'due contatti Mario Rossi': page => page.getByRole('list', { name: 'Contatti' }).getByRole('button', { name: /^Mario Rossi/ }).nth(1),
};
function target(page, kind, name) {
  if (kind === 'il testo') return page.getByText(name);
  if (kind === 'lo stato') return page.getByRole('status').filter({ hasText: name });
  if (kind === 'la riga') return row(page, name);
  if (kind === 'la prima regola') return page.getByRole('list', { name: 'Regole' }).getByText(/^1\./).filter({ hasText: name });
  if (kind === 'il pulsante disabilitato') return page.getByRole('button', { name, disabled: true });
  if (kind === 'il pulsante attivo') return page.getByRole('button', { name, pressed: true });
  return page.getByRole(roles[kind], { name });
}

export default function outcomes(Stop) {
  async function check(locator, absent) {
    const expected = !absent;
    const first = locator.filter({ visible: true }).first();
    await first.waitFor({ state: expected ? 'visible' : 'hidden' });
    const observed = await first.isVisible();
    function expectVisibility(wanted) {
      if (observed !== wanted) throw new Stop('FINAL_VISIBILITY_MISMATCH');
    }
    expectVisibility(expected);
    // Countercheck the opposite expectation on the same captured UI state, without a second gesture.
    assert.throws(() => expectVisibility(!expected), { code: 'FINAL_VISIBILITY_MISMATCH' });
    return { visible: observed, opposite_rejected: true };
  }
  const names = [...Object.keys(roles), 'il testo', 'lo stato', 'la riga', 'il pulsante attivo', 'il pulsante disabilitato', 'la prima regola'];
  return [
    [new RegExp('^al termine (non )?trovo (' + names.join('|') + ') "([^"]+)"$'),
      ({ page }, absent, kind, name) => check(target(page, kind, name), absent)],
    ...Object.entries(states).map(([text, locate]) => ['al termine trovo ' + text, ({ page }) => check(locate(page), false)]),
  ];
}
