// Writes the Markdown of docs/ux-flows from the flow definitions: one page per flow and the index.
// The pages are generated: change the definition in flussi/*.mjs and run run.mjs, not the .md.

/** The categories, in the order of the index. A flow names one in `category`. */
export const CATEGORIES = [
  ['Avvio e accesso', 'Che cosa si vede prima della posta: l’apertura, l’accesso dell’edizione Professional, le credenziali.'],
  ['Finestra e navigazione', 'La cornice comune a tutte le pagine: barra del titolo, barra laterale, palette dei comandi, aspetto.'],
  ['Posta: leggere e organizzare', 'L’elenco, il pannello di lettura e le azioni sui messaggi.'],
  ['Posta: cercare', 'La ricerca nella posta, i filtri e l’ordinamento.'],
  ['Posta: scrivere', 'Il compositore: nuovo messaggio, risposte, bozze, invio.'],
  ['Calendario', 'Le viste del calendario e gli eventi.'],
  ['Rubrica', 'I contatti e le rubriche.'],
  ['Riunioni', 'Registrazioni, trascrizioni e riassunti delle riunioni.'],
  ['Assistente', 'Le domande sulla propria posta.'],
  ['Attività', 'Che cosa sta facendo e che cosa ha fatto Qamille, e come si annulla.'],
  ['Impostazioni', 'Una sezione per flusso.'],
];

const GENERATED = '<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->';

/** The body of a step's `run` as the lines an agent types: without the function around it. */
function code(run) {
  const source = run.toString();
  const block = source.match(/^async \(page\) => \{\n([\s\S]*)\n\s*\}$/);
  if (!block) return `await ${source.replace(/^async \(page\) => /, '')};`;
  const lines = block[1].split('\n');
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.match(/^ */)[0].length));
  return lines.map((line) => line.slice(indent)).join('\n');
}

/** The helpers of the flow's file that its steps call (and those they call), as the lines to define first. */
function helpersUsed(flow) {
  const all = flow.helpers ?? {};
  const text = (value) => (typeof value === 'function' ? value.toString() : JSON.stringify(value));
  const used = new Set();
  const scan = (source) => {
    for (const name of Object.keys(all)) {
      if (used.has(name) || !new RegExp(`\\b${name}\\(`).test(source)) continue;
      used.add(name);
      scan(text(all[name]));
    }
  };
  for (const step of flow.steps) scan(code(step.run));
  return Object.keys(all).filter((name) => used.has(name)).map((name) => `const ${name} = ${text(all[name])};`);
}

const list = (items) => items.map((item) => `- ${item}`).join('\n');
const source = (file) => `[\`${file}\`](../../../${file})`;

export function flowPage(flow, asked, slug) {
  const out = [GENERATED, '', `# ${flow.title}`, ''];
  out.push('| | |', '|---|---|');
  out.push(`| Categoria | ${flow.category} |`, `| Pagina | ${flow.page} |`, `| Id | \`${flow.id}\` |`);
  out.push(`| Riproduzione | \`node docs/ux-flows/agente/run.mjs ${flow.id}\` |`, '');
  out.push(flow.goal, '');
  out.push('## Punto di partenza', '', flow.before ?? 'L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.', '');
  if (flow.init) {
    out.push('Prima che l’app parta, l’agente prepara l’anteprima (`page.addInitScript`):', '', '```js', flow.init.toString(), '```', '');
    if (flow.initArg !== undefined) out.push(`con argomento \`${JSON.stringify(flow.initArg)}\`.`, '');
  }
  if (flow.viewport) out.push(`Finestra di ${flow.viewport.width}×${flow.viewport.height} px.`, '');
  if (flow.dark) out.push('Aspetto scuro del sistema (`colorScheme: \'dark\'`).', '');
  if (flow.diagram) out.push('## Mappa del flusso', '', '```mermaid', flow.diagram.trim(), '```', '');
  out.push('## Passi', '');
  const helpers = helpersUsed(flow);
  if (helpers.length) out.push('I passi usano questi aiuti, da definire una volta:', '', '```js', ...helpers, '```', '');
  for (const [index, step] of flow.steps.entries()) {
    out.push(`### ${index + 1}. ${step.user}`, '');
    if (step.see) out.push(step.see, '');
    if (step.shot) out.push(`![${step.user}](../screenshot/${flow.id}/${slug(index, step)})`, '');
    out.push('Per un agente:', '', '```js', code(step.run), '```', '');
    if (asked[index]?.length) out.push(`Comandi al backend: ${asked[index].map((name) => `\`${name}\``).join(', ')}.`, '');
  }
  if (flow.variants?.length) out.push('## Varianti e casi limite', '', list(flow.variants), '');
  if (flow.native?.length) out.push('## Nell’app installata', '', 'L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:', '', list(flow.native), '');
  if (flow.sources?.length) out.push('## Codice', '', list(flow.sources.map(source)), '');
  return out.join('\n');
}

export function indexPage(flows) {
  const out = [GENERATED, '', '# Flussi UX di Qamille', ''];
  out.push(
    'Ogni funzione di Qamille come la vede chi la usa: i passi, uno screenshot vero per ogni passo e le istruzioni con cui un agente li ripete.',
    '',
    '- [Come riprodurre i flussi](riprodurre.md): avviare l’anteprima, lanciare un flusso, scriverne uno nuovo.',
    '- [Mappa delle schermate](mappa-schermate.md): le pagine dell’app e come si passa dall’una all’altra.',
    `- ${flows.length} flussi, ${flows.reduce((sum, flow) => sum + flow.steps.filter((step) => step.shot).length, 0)} screenshot, presi dall’anteprima con i dati di esempio (\`desktop/src/lib/sample.json\`).`,
    '',
    '## Per categoria',
    '',
  );
  const unknown = flows.filter((flow) => !CATEGORIES.some(([name]) => name === flow.category));
  if (unknown.length) throw new Error(`no such category: ${unknown.map((flow) => `${flow.id} (${flow.category})`).join(', ')}`);
  for (const [name, what] of CATEGORIES) {
    const mine = flows.filter((flow) => flow.category === name);
    if (!mine.length) continue;
    out.push(`### ${name}`, '', what, '', '| Flusso | Pagina | Che cosa fa la persona | Passi |', '|---|---|---|---|');
    for (const flow of mine) out.push(`| [${flow.title}](flussi/${flow.id}.md) | ${flow.page} | ${flow.summary} | ${flow.steps.length} |`);
    out.push('');
  }
  out.push('## Per pagina', '', 'La pagina è il posto dell’app in cui il flusso comincia.', '');
  const pages = [...new Set(flows.map((flow) => flow.page))];
  for (const page of pages) {
    out.push(`### ${page}`, '');
    out.push(list(flows.filter((flow) => flow.page === page).map((flow) => `[${flow.title}](flussi/${flow.id}.md) · ${flow.category}`)), '');
  }
  return out.join('\n');
}
