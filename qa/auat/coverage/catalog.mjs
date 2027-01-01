// Run from the repository root in the preview job, with desktop's pinned TypeScript.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ts = createRequire(path.resolve('desktop/package.json'))('typescript');
const entries = [];
const labels = [];
const norm = text => text.replace(/\s+/g, ' ').trim();
const read = file => fs.readFileSync(file, 'utf8');
function add(file, line, kind, description, name) {
  const label = name && norm(name);
  if (label && !labels.includes(label)) labels.push(label);
  entries.push({ file, line, kind, description: norm(description).slice(0, 130), label: label ? labels.indexOf(label) : null });
}

function literal(node) {
  if (!node) return;
  if (ts.isJsxExpression(node)) return literal(node.expression);
  if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) return norm(node.text);
  if (ts.isCallExpression(node) && /^(tr|t)$/.test(node.expression.getText())) return literal(node.arguments[0]);
}
function props(nodes) {
  return Object.fromEntries(nodes.filter(n => n.name).map(n => [n.name.getText().replace(/['"]/g, ''), n.initializer]));
}
function scan(file, source) {
  const doc = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  function enclosingLabel(node) {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (!ts.isJsxElement(parent)) continue;
      const opening = parent.openingElement;
      if (/^(FieldRow|FormField|Field|SettingRow)$/.test(opening.tagName.getText())) {
        return props(opening.attributes.properties).label;
      }
    }
  }
  function visit(node) {
    const record = (kind, text, label) => add(file, doc.getLineAndCharacterOfPosition(node.getStart(doc)).line + 1, kind, text, label);
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      const p = props(node.attributes.properties);
      const role = literal(p.role);
      if (tag === 'CaptionButtons') {
        for (const key of ['onMinimize', 'onMaximizeToggle', 'onClose']) {
          if (p[key]) record('Finestra', key + ' ' + p[key].getText());
        }
      }
      if (/(?:button|^a$|input|textarea|field|select|combobox|checkbox|switch|toggle|radio|menu|toolbar|tabs?|tabitem|modal|dialog|[pP]opover|window|command|navitem|itemrow|option|link|form|slider|searchbox|textbox|spinbutton|listbox|treeitem)$/i.test(tag) ||
          /^(button|link|textbox|dialog|alertdialog|menu|tab|checkbox|switch|option|combobox|slider|radio|searchbox)$/.test(role) ||
          Object.keys(p).some(key => /^(onClick|onDoubleClick|onChange|onSelect|onPress|onSubmit|onValueChange|onCheckedChange|onContextMenu|onKeyDown|contentEditable)$/.test(key))) {
        const children = ts.isJsxOpeningElement(node) ? node.parent.children.filter(c => !ts.isJsxText(c) || norm(c.text)) : [];
        const name = p['aria-label'] ?? p.label ?? p.title ?? enclosingLabel(node) ?? p.placeholder ?? children.find(n => literal(n)) ?? p.id ?? children[0];
        const handler = p.onClick ?? p.onChange ?? p.onSelect ?? p.onSubmit ?? p.onKeyDown;
        record(role ?? tag, (name?.getText() ?? tag) + (handler ? ' ' + handler.getText() : ''), literal(name));
      }
    } else if (ts.isVariableDeclaration(node) && ['SECTION_NAMES', 'FOLDERS', 'SECTIONS', 'CATEGORIES'].includes(node.name.getText()) &&
        node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      for (const field of node.initializer.properties) {
        if (!field.initializer || !ts.isArrayLiteralExpression(field.initializer)) continue;
        add(file, doc.getLineAndCharacterOfPosition(field.getStart(doc)).line + 1,
          'Navigazione', field.getText(), literal(field.initializer.elements[0]));
      }
    } else if (ts.isObjectLiteralExpression(node)) {
      const p = props(node.properties);
      if (p.label && (p.value || p.onSelect || p.run || p.onClick || p.action || p.id)) {
        record(p.run ? 'Comando' : 'Voce', node.getText(), literal(p.label));
      }
    } else if (ts.isCallExpression(node)) {
      const fn = node.expression.getText();
      const [first, second] = node.arguments;
      if ((fn === 'entry' || (fn === 'change' && file.endsWith('/row-menu.ts'))) && literal(first) && second) record('Menu nativo', node.getText(), literal(second));
      if (fn === 'guardedButton') record('Conferma', node.getText(), literal(first));
      if (fn === 'el' && ['button', 'input', 'select', 'a', 'textarea'].includes(literal(first))) {
        record(literal(first), node.getText(), second && ts.isObjectLiteralExpression(second) && literal(props(second.properties).text));
      }
    } else if (ts.isIfStatement(node) || ts.isConditionalExpression(node)) {
      const condition = (ts.isIfStatement(node) ? node.expression : node.condition).getText();
      if (/\b(?:e|event|ev|keyboardEvent|nativeEvent)\.(?:key|ctrlKey|metaKey|altKey)\b|event\.code\s*===?\s*['"](?:Numpad|Digit)/.test(condition) && !condition.includes('qamille:')) {
        const owner = file.endsWith('/admin/app.js') && ts.findAncestor(node, ts.isFunctionDeclaration);
        record('Tastiera', owner ? owner.name.getText() + ' ' + condition : condition);
      }
    } else if (ts.isCaseClause(node) && /\.(key|code)\b/.test(node.parent.parent.expression.getText())) {
      record('Tastiera', node.expression.getText());
    }
    ts.forEachChild(node, visit);
  }
  visit(doc);
}

// A small witness covers translated, dynamic and disabled controls, menus and keyboard guards.
scan('sample.tsx', "<Button disabled aria-label={tr('Salva','Save')} />;\n<Input onChange={f}/>;\nif (e.key === 'Enter') f();\nentry('open', tr('Apri', 'Open'));");
assert.deepEqual(entries.map(row => [row.kind, row.line, row.label]), [
  ['Button', 1, 0], ['Input', 2, null], ['Tastiera', 3, null], ['Menu nativo', 4, 1],
]);
entries.length = labels.length = 0;
for (const name of fs.readdirSync('desktop/src', { recursive: true }).sort()) {
  if (!/\.tsx?$/.test(name) || name.endsWith('.d.ts')) continue;
  const file = 'desktop/src/' + name.replaceAll('\\', '/');
  if (file.endsWith('.tsx') && !file.includes('/ui/')) add(file, 1, 'Componente', path.basename(file, '.tsx'));
  scan(file, read(file));
}
scan('server/src/http/admin/app.js', read('server/src/http/admin/app.js'));
function markup(file, regex, visit) {
  const source = read(file);
  for (const match of source.matchAll(regex)) visit(match, source.slice(0, match.index).split('\n').length);
}
const admin = 'server/src/http/admin/index.html';
const html = read(admin);
const names = new Map([...html.matchAll(/<label\b[^>]*for="([^"]+)"[^>]*>([^<]+)/g)].map(m => [m[1], m[2]]));
for (const [, body] of html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)) {
  const id = /<(?:input|select)\b[^>]*\bid="([^"]+)"/.exec(body)?.[1];
  if (id) names.set(id, body.replace(/<[^>]*>/g, ' '));
}
assert.equal(norm(names.get('new-username')), 'Username');
assert.equal(norm(names.get('embedding-key-remove')), 'Togli la chiave salvata');
markup(admin, /<(button|input|select|textarea|a|form|section)\b([^>]*)>/g, (m, line) => {
  const [, kind, attrs] = m;
  const id = /\bid="([^"]+)"/.exec(attrs)?.[1];
  const text = kind === 'button' || kind === 'a'
    ? html.slice(m.index + m[0].length).split('</' + kind + '>')[0].split('<span class="when-armed">')[0].replace(/<[^>]*>/g, ' ')
    : names.get(id);
  add(admin, line, kind, attrs, text);
});
const tray = 'desktop/src-tauri/src/background.rs';
markup(tray, /MenuItem::with_id\([^,]+,\s*"([^"]+)"/g, (m, line) => add(tray, line, 'Tray', m[1]));
for (const name of ['native_feel', 'window_shell']) {
  const native = 'desktop/src-tauri/src/' + name + '.rs';
  markup(native, /^[ \t]*(?:if .*VK_\w+|.*SetAreBrowserAcceleratorKeysEnabled).*$/gm, (m, line) => add(native, line, 'Tastiera nativa', m[0]));
}
assert.ok(entries.some(e => e.kind === 'Tray') && entries.some(e => e.kind === 'Tastiera'));
assert.equal(entries.filter(e => e.file === admin && e.kind === 'section').length, 5);
assert.ok(entries.some(e => e.kind === 'Tastiera nativa' && e.description.includes('VK_SPACE')));
assert.ok(entries.some(e => e.kind === 'Menu nativo' && e.description.includes('moveToTrash')));
assert.ok(entries.some(e => e.kind === 'Finestra' && e.description.includes('onMaximizeToggle')));
assert.ok(entries.some(e => e.kind === 'Navigazione' && labels[e.label] === 'Regole'));
assert.ok(!entries.some(e => e.kind === 'Tastiera' && e.description.includes('CommandError')));
fs.writeFileSync('desktop/dist/auat-controls.json', JSON.stringify({ entries, labels }));
console.log(entries.length + ' riferimenti UI e ' + labels.length + ' etichette statiche.');
