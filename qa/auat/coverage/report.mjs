// From qa/auat/engine, after downloading the isolated preview and all selected units.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runsIn } from '../engine/core/report.mjs';
import { links } from './links.mjs';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const { entries, labels } = read('../../../desktop/dist/auat-controls.json');
const { cases, sources, references, specific } = await links();
const last = new Map();
const counters = new Map();
for (const run of runsIn('runs')) for (const row of run.lines) {
  last.set(row.id, row.outcome);
  counters.set(row.id, row.observed?.opposite_rejected === true);
}
const passed = new Set([...last.keys()].filter(id => last.get(id) === 'passed'));
const traces = fs.readdirSync('runs', { recursive: true }).filter(file => path.basename(path.dirname(file)) === 'controls' && file.endsWith('.json'))
  .map(file => read(path.join('runs', file))).filter(t => passed.has(t.id));
assert.deepEqual(new Set(traces.map(t => t.id)), passed, 'Every pass needs its own trace');
const named = new Map();
const keys = new Map(labels.map((text, index) => [text.toLowerCase(), index]));
for (const c of cases) for (const step of c.texts) {
  for (const match of step.matchAll(/«([^»]+)»|"([^"]+)"/g)) {
    const index = keys.get((match[1] ?? match[2]).toLowerCase());
    if (index === undefined) continue;
    if (!named.has(index)) named.set(index, new Set());
    named.get(index).add(c.id);
  }
}
function locations(kind, label) {
  return traces.filter(t => t[kind][label] !== undefined).map(t => t.id + '/' + t[kind][label]);
}
const quote = value => {
  const text = String(value).replaceAll('"', '""');
  return '"' + (/^[\s=+\-@]/.test(text) ? "'" : '') + text + '"';
};
assert.equal(quote('=1+2'), '"\'=1+2"');
const csv = (name, rows) => fs.writeFileSync('runs/' + name + '.csv', '\uFEFF' +
  rows.map(row => row.map(quote).join(';')).join('\r\n') + '\r\n');

const header = ['File', 'Riga', 'Tipo', 'Etichetta statica', 'Espressione', 'Casi del componente', 'Casi del comando',
  'Casi che citano l’etichetta', 'Etichetta osservata in caso/passo', 'Evento con etichetta in caso/passo', 'Da verificare'];
const rows = [];
const gaps = [];
const counts = new Map();
for (const e of entries) if (e.label !== null) counts.set(e.label, (counts.get(e.label) ?? 0) + 1);
for (const { file, line, kind, description, label } of entries) {
  const key = path.basename(file).replace(/\.tsx$/, '');
  const related = [...new Set([...(sources.get(file) ?? []), ...(references[key] ?? [])])];
  const direct = specific(file, description);
  const mentions = [...(named.get(label) ?? [])];
  const seen = locations('seen', label);
  const used = locations('used', label);
  const note = !related.length && !mentions.length && !direct.length ? 'Nessun riferimento' : kind === 'Componente' ? 'Verificare i singoli comandi' :
    label === null ? 'Senza etichetta statica' : counts.get(label) > 1 ? 'Etichetta non univoca' :
      used.length ? 'Verificare effetto' : seen.length ? 'Solo osservazione' : 'Nessun evento o osservazione';
  const row = [file, line, kind, labels[label] ?? '', description, related.join(' '), direct.join(' '), mentions.join(' '), seen.join(' '), used.join(' '), note];
  rows.push(row);
  if (kind !== 'Componente' && !direct.length && !mentions.length && (!used.length || counts.get(label) > 1)) gaps.push(row);
}
csv('controlli', [header, ...rows]);
csv('senza-riferimenti', [header, ...gaps]);
csv('scenari', [['Caso', 'Unità', 'Riga', 'Titolo', 'Motore', 'Ultimo esito', 'Visibilità opposta respinta', 'Massimo controlli per schermata'],
  ...cases.map(c => [c.id, c.unit, c.line, c.title, c.run ? 'AUAT' : 'Esterno o manuale', last.get(c.id) ?? 'not run', counters.get(c.id) ? 'sì' : '—',
    traces.find(t => t.id === c.id)?.peak ?? ''])]);
const distinct = kind => new Set(traces.flatMap(t => Object.keys(t[kind]))).size;
const components = entries.filter(e => e.kind === 'Componente');
console.log([
  '## Censimento UI di Qamille',
  '',
  '- ' + components.length + ' moduli React dell’app, ' + (rows.length - components.length) + ' dichiarazioni rilevate tra controlli, menu, contenitori e condizioni di tastiera.',
  '- ' + gaps.length + ' dichiarazioni senza caso puntuale, citazione o evento univoco. Vedi \`senza-riferimenti.csv\`.',
  '- ' + labels.length + ' etichette statiche distinte. Nelle prove superate ne compaiono ' + distinct('seen') + ' nell’albero accessibile e ' + distinct('used') + ' negli eventi.',
  '- ' + [...counters.values()].filter(Boolean).length + ' verifiche finali hanno respinto anche l’attesa di visibilità opposta.',
  '- ' + passed.size + ' casi superati su ' + cases.filter(c => c.run).length + ' collegati. Vedi \`scenari.csv\` e il report AUAT per gli esiti.',
  '',
  'In \`controlli.csv\` l’etichetta può ricorrere in più punti. Un evento o una citazione non certifica l’effetto del controllo.',
].join('\n'));
