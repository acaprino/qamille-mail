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
// Read the playbook's pipe tables by their first heading. Ignore unrelated tables, including the blank report template.
function tableRows(markdown, heading, file) {
  const rows = [];
  const ids = new Set();
  for (const [table] of markdown.matchAll(/(?:^\|.*(?:\r?\n|$))+/gm)) {
    const [header, divider, ...body] = table.trim().split('\n').map((line) =>
      line.trim().slice(1).replace(/\|$/, '').split(/(?<!\\)\|/).map((field) => field.trim()));
    if (header[0] !== heading) continue;
    assert.ok(divider?.length === header.length && divider.every((cell) => /^:?-+:?$/.test(cell)) && body.length,
      file + ': missing table divider or cases under ' + header.join(' | '));
    for (const fields of body) {
      assert.ok(fields.length === header.length && fields.every(Boolean), file + ': incomplete row ' + fields.join(' | '));
      if (heading === 'ID') {
        assert.ok(!ids.has(fields[0]), file + ': duplicate ID ' + fields[0]);
        ids.add(fields[0]);
      }
      rows.push(fields);
    }
  }
  return rows;
}

function documentedFlows(markdown) {
  return tableRows(markdown, 'Prova', 'flussi.md').map(([guide, end, test]) => {
    const flow = /^\[[^\]]+\]\(\.\.\/ux-flows\/flussi\/([\w-]+)\.md\)$/.exec(guide);
    assert.ok(flow && end, 'Missing flow link or final check: ' + guide);
    assert.match(test, /\[[^\]]+\]\([^\s)]+\)/, 'Missing related test link: ' + guide);
    return flow[1];
  });
}

const example = '| Prova | Verifica finale | Test correlato |\r\n|---|---|---|\r\n' +
  '| [Apri](../ux-flows/flussi/apri.md) | Rileggi | [Test](apri.mjs) |';
assert.deepEqual(documentedFlows(example), ['apri']);
assert.throws(() => documentedFlows(example.replace('Rileggi', '')), /incomplete row/);
assert.throws(() => documentedFlows(example.replace('[Test](apri.mjs)', 'Test')), /Missing related test/);
const matrix = '| ID | Azione | Esito |\n|---|---|---|\n| 01.1 | Apri | Visibile |';
assert.deepEqual(tableRows(matrix, 'ID', 'example.md'), [['01.1', 'Apri', 'Visibile']]);
assert.throws(() => tableRows(matrix.replace('01.1', ''), 'ID', 'example.md'), /incomplete row/);
assert.throws(() => tableRows(matrix + '\n\n' + matrix, 'ID', 'example.md'), /duplicate ID/);

const documented = documentedFlows(inventory);
assert.equal(new Set(flows).size, flows.length, 'Duplicate UX flow');
assert.deepEqual(documented.sort(), flows.sort(), 'Add each UX flow and its end condition to the playbook once');
assert.deepEqual(fs.readdirSync(path.join(docs, 'ux-flows/flussi')).filter((f) => f.endsWith('.md')).sort(),
  flows.map((id) => id + '.md').sort(), 'Each published guide needs a matching recipe');

const cases = tableRows(read('playbook/mcp.md'), 'N.', 'mcp.md');
const names = new Set();
for (const [i, [id, profile, action, tools, expected]] of cases.entries()) {
  assert.equal(Number(id), i + 1, 'MCP case number');
  assert.ok(profile && action && tools && expected, 'Missing MCP case field: ' + id);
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

let matrixCases = 0;
for (const file of fs.readdirSync(path.join(docs, 'playbook')).filter((name) => name.endsWith('.md'))) {
  const markdown = read('playbook/' + file);
  matrixCases += tableRows(markdown, 'ID', file).length;
  for (const [, target] of markdown.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (!target.includes('://')) assert.ok(fs.existsSync(path.resolve(docs, 'playbook', target)), file + ' → ' + target);
  }
}
console.log(`Playbook: ${flows.length} UX flows, ${matrixCases} matrix cases, ${cases.length} MCP cases, ${names.size} tools`);
