// Fast inventory checks in test:unit. No browser, IPC, mail provider or executable.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buttonsUnderNotices, controlChecklist } from '../../docs/ux-flows/agente/controlli.mjs';

const docs = path.resolve(import.meta.dirname, '../../docs');
const read = (file) => fs.readFileSync(path.join(docs, file), 'utf8');
const inventory = read('playbook/flussi.md');
const recipes = path.join(docs, 'ux-flows/agente/flussi');
const flows = [];
for (const name of fs.readdirSync(recipes).filter((file) => file.endsWith('.mjs'))) {
  const { default: entries } = await import(pathToFileURL(path.join(recipes, name)));
  for (const flow of entries) {
    flows.push(flow.id);
    assert.ok(flow.steps.length > 0, flow.id);
    for (const step of flow.steps) {
      assert.ok(step.user && step.see && typeof step.run === 'function', flow.id + ': action and expected result');
    }
  }
}
const documented = [...inventory.matchAll(/\(\.\.\/ux-flows\/flussi\/([\w-]+)\.md\)/g)].map((m) => m[1]);
assert.equal(new Set(flows).size, flows.length, 'Duplicate UX flow');
assert.deepEqual(documented.sort(), flows.sort(), 'Add each UX flow and its end condition to the playbook once');
assert.deepEqual(fs.readdirSync(path.join(docs, 'ux-flows/flussi')).filter((f) => f.endsWith('.md')).sort(),
  flows.map((id) => id + '.md').sort(), 'Each published guide needs a matching recipe');

const cases = read('playbook/mcp.md').split('\n').filter((line) => /^\| \d+ \|/.test(line));
const names = new Set();
for (const [i, line] of cases.entries()) {
  const [, id, profile, action, tools, expected] = line.split('|').map((field) => field.trim());
  assert.equal(Number(id), i + 1, 'MCP case number');
  assert.ok(profile && action && tools && expected, line);
  for (const match of tools.matchAll(/`([a-z_0-9]+)`/g)) names.add(match[1]);
}
assert.deepEqual([...names].sort(), JSON.parse(read('mcp-tools.json')).map((tool) => tool.name).sort(),
  'Add a playbook case for each MCP tool');

const controls = controlChecklist('Test', [
  '- navigation "Menu":', '  - button "Undo"', '  - button "Undo" [disabled]',
  '  - menuitemcheckbox "Visible" [checked]', '  - tablist:', '    - tab "Mail" [selected]',
  '  - textbox', '  - link "Open":', '  - text: button',
].join('\n'));
assert.equal(controls.match(/^- \[ \]/gm)?.length, 6);
assert.match(controls, /2\. .*Undo.*disabled/);
assert.match(controls, /menuitemcheckbox .*checked/);
const button = (x, disabled = false) => ({
  closest: () => disabled,
  checkVisibility: () => true,
  getBoundingClientRect: () => ({ x, y: 10, width: 20, height: 20 }),
  getAttribute: () => 'Undo',
});
const covered = buttonsUnderNotices({
  innerWidth: 100,
  innerHeight: 100,
  document: {
    querySelectorAll: () => [button(24), button(24, true), button(50), button(110)],
    elementFromPoint: (x, y) => ({ closest: (selector) => selector.includes('toast') && x === 34 && y === 20 }),
  },
});
assert.deepEqual(covered, ['Undo (34, 20)']);
assert.match(controlChecklist('Undo', '- button "Undo"', covered), /avviso copre il centro di Undo \(34, 20\)/);

for (const file of fs.readdirSync(path.join(docs, 'playbook')).filter((name) => name.endsWith('.md'))) {
  for (const [, target] of read('playbook/' + file).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (!target.includes('://')) assert.ok(fs.existsSync(path.resolve(docs, 'playbook', target)), file + ' → ' + target);
  }
}
console.log(`Playbook: ${flows.length} UX flows, ${cases.length} MCP cases, ${names.size} tools`);
