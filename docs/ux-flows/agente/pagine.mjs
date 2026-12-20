import { DEFAULT_URL, NOW, finish, options, prepare, slug } from './recipe.mjs';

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
  ['Impostazioni', 'Preferenze dell’app, account, servizi e moduli.'],
];

const GENERATED = '<!-- Pagina generata da docs/ux-flows/agente: si cambia la definizione del flusso, non questo file. -->';

// Keep the original function, including its scope, strings and return value. Cutting
// out its body with a regexp also cut out braces on one-line and CRLF definitions.
const literal = (value) => {
  if (value === undefined) return 'undefined';
  if (typeof value !== 'function') {
    // The example must get exactly the same data as addInitScript.
    return JSON.stringify(value, function (key, item) {
      if (typeof item === 'undefined' || typeof item === 'function' || typeof item === 'symbol' ||
          (typeof item === 'number' && !Number.isFinite(item)) ||
          (item && typeof item === 'object' && !Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype) ||
          this[key] !== item) throw new Error('Recipe data must be plain JSON');
      return item;
    });
  }
  const source = value.toString().replaceAll('\r\n', '\n');
  if (!/^(?:async\s+)?(?:function\b|\(|[\w$]+\s*=>)/.test(source) || source.includes('[native code]')) {
    throw new Error('Use an arrow or a standalone function in the recipe');
  }
  return source;
};

function setup(flow) {
  return [
    `const context = await browser.newContext(${JSON.stringify(options(flow), null, 2)});`,
    'const page = await context.newPage();',
    `const prepare = ${literal(prepare)};`,
    `const finish = ${literal(finish)};`,
    `const init = ${literal(flow.init)};`,
    `const initArg = ${literal(flow.initArg)};`,
    `await prepare(page, process.env.QAMILLE_PREVIEW_URL || '${DEFAULT_URL}', '${NOW}', init, initArg, ${flow.ready !== false});`,
    // Include data and indirect helpers as well as direct calls. No parsing of JS identifiers.
    ...Object.entries(flow.helpers ?? {}).map(([name, value]) => `const ${name} = ${literal(value)};`),
  ];
}

const list = (items) => items.map((item) => `- ${item}`).join('\n');
const source = (file) => `[\`${file}\`](../../../${file})`;

export function flowPage(flow, asked) {
  const out = [GENERATED, '', `# ${flow.title}`, ''];
  out.push('| | |', '|---|---|');
  out.push(`| Categoria | ${flow.category} |`, `| Pagina | ${flow.page} |`, `| Id | \`${flow.id}\` |`);
  out.push(`| Riproduzione su una macchina autorizzata | \`node docs/ux-flows/agente/run.mjs ${flow.id}\` |`, '');
  out.push(flow.goal, '');
  out.push('## Punto di partenza', '', flow.before ?? 'L’anteprima appena aperta: Posta in arrivo, con i dati di esempio.', '');
  out.push('Con Chromium già aperto come `browser` ([guida](../riprodurre.md)), esegui questi blocchi in ordine nello stesso modulo. Ogni passo usa lo stato lasciato dal precedente.', '', '```js', ...setup(flow), '```', '');
  if (flow.diagram) out.push('## Mappa del flusso', '', '```mermaid', flow.diagram.trim(), '```', '');
  out.push('## Passi', '');
  for (const [index, step] of flow.steps.entries()) {
    out.push(`### ${index + 1}. ${step.user}`, '');
    if (step.see) out.push(step.see, '');
    if (step.shot && (asked || !step.recapture)) out.push(`![${step.user}](../screenshot/${flow.id}/${slug(index, step)})`, '');
    if (!asked && step.recapture) out.push('_Immagine da aggiornare alla prossima acquisizione._', '');
    out.push('Per un agente', '', '```js', `await (${literal(step.run)})(page);`, `await finish(page, ${!!step.keepPointer}, ${step.settle ?? 300});`, '```', '');
    if (asked?.[index]?.length) out.push(`Richieste osservate durante il passo, anche in background: ${asked[index].map((name) => `\`${name}\``).join(', ')}.`, '');
  }
  out.push('Alla fine del flusso chiudi il contesto con `await context.close()`.', '');
  if (flow.variants?.length) out.push('## Varianti e casi limite', '', list(flow.variants), '');
  if (flow.native?.length) out.push('## Nell’app installata', '', 'L’anteprima nel browser non mostra tutto ciò che fa l’app su Windows:', '', list(flow.native), '');
  if (flow.sources?.length) out.push('## Codice', '', list(flow.sources.map(source)), '');
  return out.join('\n');
}

export function indexPage(flows, captured = true) {
  const out = [GENERATED, '', '# Flussi UX di Qamille', ''];
  out.push(
    'Percorsi in Qamille con i passi, le immagini disponibili e le istruzioni per ripeterli. Le varianti descrivono anche casi che le immagini non mostrano.',
    '',
    '- [Playbook dei test](../playbook/README.md) con controlli per pulsante, casi di errore e prove complete fino alla persistenza.',
    '- [Come riprodurre i flussi](riprodurre.md): avviare l’anteprima, lanciare un flusso, scriverne uno nuovo.',
    '- [Mappa delle schermate](mappa-schermate.md): le pagine dell’app e come si passa dall’una all’altra.',
    `- ${flows.length} flussi, ${flows.reduce((sum, flow) => sum + flow.steps.filter((step) => step.shot && (captured || !step.recapture)).length, 0)} screenshot pubblicati dall’anteprima con i dati di esempio (\`desktop/src/lib/sample.json\`).`,
    ...(!captured ? [`- Restano da acquisire ${flows.reduce((sum, flow) => sum + flow.steps.filter((step) => step.shot && step.recapture).length, 0)} immagini. I passi interessati lo indicano. Le richieste al backend verranno rilevate alla prossima acquisizione.`] : []),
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
  out.push('## Per pagina', '', 'La pagina indica dove si svolge la funzione. Il punto di partenza e i passi per arrivarci sono nella scheda del flusso.', '');
  const pages = [...new Set(flows.map((flow) => flow.page))];
  for (const page of pages) {
    out.push(`### ${page}`, '');
    out.push(list(flows.filter((flow) => flow.page === page).map((flow) => `[${flow.title}](flussi/${flow.id}.md) · ${flow.category}`)), '');
  }
  return out.join('\n');
}
