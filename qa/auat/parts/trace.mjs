import fs from 'node:fs';
import path from 'node:path';

const traces = new WeakMap();
const output = process.env.AUAT_CONTROL_DIR;
const names = new Map();
const normalize = text => text.replace(/\s+/g, ' ').trim().toLowerCase();

// Only the source catalogue and numeric references leave the browser. Never persist DOM,
// input values, screenshots of credentials, event payloads, page errors or mail content.
function listen() {
  const events = [];
  window.__auatEvents = events;
  const record = event => {
    const control = event.target.closest?.('button,input,textarea,select,a,[role],[contenteditable]');
    if (!control) return;
    const label = control.ariaLabel || control.title || control.labels?.[0]?.innerText ||
      (control.matches('button,a,[role^=menuitem],[role=option],[role=tab]') ? control.innerText : '');
    if (label) events.push(label);
  };
  for (const type of ['click', 'change', 'input', 'contextmenu']) document.addEventListener(type, record, true);
}

function collect(trace, labels, kind, step) {
  for (const label of labels) {
    const id = names.get(normalize(label));
    if (id !== undefined) trace[kind][id] ??= step;
  }
}

export async function checkpoint(s, step) {
  const trace = traces.get(s.page);
  if (!output) return;
  const tree = await s.page.locator('body').ariaSnapshot();
  const controls = [...tree.matchAll(/^\s*- (button|checkbox|combobox|gridcell|link|listbox|menuitem(?:checkbox|radio)?|option|radio|searchbox|slider|spinbutton|switch|tab|textbox|treeitem)\b(?: "([^"]*)")?/gm)];
  trace.peak = Math.max(trace.peak, controls.length);
  collect(trace, controls.map(m => m[2] ?? ''), 'seen', step);
  collect(trace, await s.page.evaluate(() => window.__auatEvents.splice(0)), 'used', step);
}

export function traced(actions, Stop) {
  return actions.map(([pattern, action]) => [pattern, async (s, ...args) => {
    const { page } = s;
    const [id, position] = s.doing.split(' / ');
    if (position === '1') {
      page.setDefaultTimeout(9000);
      const trace = { id, peak: 0, seen: {}, used: {} };
      traces.set(page, trace);
      page.on('pageerror', () => { trace.error = true; });
      if (output) {
        if (!names.size) {
          const catalog = JSON.parse(fs.readFileSync(new URL('../../../desktop/dist/auat-controls.json', import.meta.url), 'utf8'));
          catalog.labels.forEach((text, index) => names.set(normalize(text), index));
        }
        await page.addInitScript(listen);
      }
    }
    const result = await action(s, ...args);
    const trace = traces.get(page);
    if (output) {
      // The recipe already captured its own numbered checkpoints.
      if (!id.startsWith('GUI-') || position === '1') await checkpoint(s, id.startsWith('GUI-') ? 0 : Number(position));
      fs.mkdirSync(output, { recursive: true });
      fs.writeFileSync(path.join(output, id + '.json'), JSON.stringify(trace));
    }
    if (trace.error) throw new Stop('UNHANDLED_PAGE_ERROR');
    return result;
  }]);
}
