// Runs the flows of flussi/*.mjs on the preview, saves a screenshot of every step in ../screenshot/<flow>/
// and writes ../flussi/<flow>.md and ../README.md from the same definitions.
//
//   node docs/ux-flows/agente/run.mjs                 every flow
//   node docs/ux-flows/agente/run.mjs posta-leggere   those named (an id, or the start of one)
//   node docs/ux-flows/agente/run.mjs --no-docs ...   screenshots only
import os from 'node:os';
import { createHash } from 'node:crypto';
import { finish, slug } from './recipe.mjs';
import { select, transaction } from './output.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PREVIEW_URL, calls, launch, open, root } from './harness.mjs';
import { flowPage, indexPage } from './pagine.mjs';
import { buttonsUnderNotices, controlChecklist } from './controlli.mjs';

const withControls = process.argv.includes('--controls');
const args = process.argv.slice(2).filter((arg) => arg !== '--controls');
const writeDocs = !withControls && !args.includes('--no-docs');
const folder = path.join(import.meta.dirname, 'flussi');
const flows = [];
for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.mjs')).sort()) {
  const module = await import(pathToFileURL(path.join(folder, file)));
  flows.push(...module.default.map((flow) => ({ helpers: module.helpers, ...flow })));
}
const chosen = select(flows, args);
const index = indexPage(flows);
const manifest = 'agente/catture.json';
// Hash the recipe, helpers and descriptions, not the Markdown or PNG encoding.
const fingerprints = Object.fromEntries(flows.map((flow) => [
  flow.id, createHash('sha256').update(flowPage(flow, [])).digest('hex'),
]));
const full = chosen.length === flows.length;
const previous = path.join(root, manifest);
const last = fs.existsSync(previous) ? JSON.parse(fs.readFileSync(previous, 'utf8')) : {};
const untouched = flows.filter((flow) => !chosen.includes(flow));
const stale = untouched.filter((flow) => last[flow.id] !== fingerprints[flow.id] ||
  !fs.existsSync(path.join(root, 'flussi', flow.id + '.md')) ||
  flow.steps.some((step, i) => step.shot && !fs.existsSync(path.join(root, 'screenshot', flow.id, slug(i, step)))));
const removed = Object.keys(last).filter((id) => !Object.hasOwn(fingerprints, id));
const publish = writeDocs && (full || (!stale.length && !removed.length));
if (removed.length && full && writeDocs) {
  const orphans = removed.filter((id) => /^[a-z0-9-]+$/.test(id) && (
    fs.existsSync(path.join(root, 'flussi', id + '.md')) || fs.existsSync(path.join(root, 'screenshot', id))));
  if (orphans.length) throw new Error('Review obsolete pages and screenshots before publishing: ' + orphans.join(', '));
}

const response = await fetch(PREVIEW_URL, { signal: AbortSignal.timeout(15000) });
await response.body?.cancel();
if (!response.ok) throw new Error(`Preview HTTP ${response.status} at ${PREVIEW_URL}`);

// A filtered trial without a matching baseline must not update the public index.
const destination = publish ? root : fs.mkdtempSync(path.join(os.tmpdir(), 'qamille-ux-'));
if (!publish) {
  if (writeDocs) console.warn('A full run is needed before publishing: ' + [...stale.map((f) => f.id), ...removed].join(', '));
  console.warn('Trial output only: ' + destination);
}

async function capture(browser, flow, write) {
  const errors = [];
  const asked = [];
  const controls = [];
  const names = new Set();
  let session;
  let phase = 'startup';
  try {
    session = await open(browser, flow, errors);
    const { page } = session;
    const collect = async (label) => {
      if (!withControls) return;
      const [tree, covered] = await Promise.all([
        page.locator('body').ariaSnapshot(),
        page.evaluate(buttonsUnderNotices),
      ]);
      controls.push(controlChecklist(label, tree, covered));
    };
    await collect('0. Apertura');
    for (const [index, step] of flow.steps.entries()) {
      phase = `step ${index + 1} (${step.user})`;
      const before = (await calls(page)).length;
      await step.run(page);
      await finish(page, step.keepPointer, step.settle ?? 300);
      await collect(`${index + 1}. ${step.user}`);
      if (step.shot) {
        const name = slug(index, step);
        names.add(name);
        await page.screenshot({ path: write(`screenshot/${flow.id}/${name}`) });
      }
      asked.push([...new Set((await calls(page)).slice(before))]);
      if (errors.length) throw new Error(errors.join('\n'));
    }
    phase = 'render';
    if (writeDocs) fs.writeFileSync(write(`flussi/${flow.id}.md`), flowPage(flow, asked));
    const dir = path.join(destination, 'screenshot', flow.id);
    if (fs.existsSync(dir)) {
      for (const name of fs.readdirSync(dir)) {
        if (/^\d{2,}-[a-z0-9-]+\.png$/.test(name) && !names.has(name)) write(`screenshot/${flow.id}/${name}`, true);
      }
    }
  } catch (cause) {
    if (withControls) controls.push('**Prova interrotta** · ' + phase);
    if (session && process.env.QAMILLE_FLOW_DEBUG) {
      const { page } = session;
      try {
        const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'qamille-debug-')), flow.id + '.png');
        await page.screenshot({ path: file });
        console.error(file, (await page.locator(process.env.QAMILLE_FLOW_DEBUG).first().ariaSnapshot()).slice(0, 5000));
      } catch (debugError) {
        console.warn('Diagnostic unavailable:', debugError.message);
      }
    }
    throw new Error(`${flow.id}, ${phase}: ${cause.message}`, { cause });
  } finally {
    await session?.context.close();
    if (withControls) fs.writeFileSync(write(`controlli/${flow.id}.md`), controls.join('\n'));
  }
  if (errors.length) throw new Error(flow.id + ': ' + errors.join('\n'));
}

await transaction(destination, async (write) => {
  const browser = await launch();
  try {
    for (const flow of chosen) {
      try {
        await capture(browser, flow, write);
        console.log('captured', flow.id);
      } catch (error) {
        if (!withControls) throw error;
        // Keep the partial checklist and cover the other independent flows, but fail the run.
        console.error(error);
        process.exitCode = 1;
      }
    }
  } finally {
    await browser.close();
  }
  if (publish) {
    fs.writeFileSync(write(manifest), JSON.stringify(fingerprints, null, 2) + '\n');
    fs.writeFileSync(write('README.md'), index);
  }
});
console.log(publish ? 'Published in' : 'Preview in', destination);
