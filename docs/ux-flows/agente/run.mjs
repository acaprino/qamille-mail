// Runs the flows of flussi/*.mjs on the preview, saves a screenshot of every step in ../screenshot/<flow>/
// and writes ../flussi/<flow>.md and ../README.md from the same definitions.
//
//   node docs/ux-flows/agente/run.mjs                 every flow
//   node docs/ux-flows/agente/run.mjs posta-leggere   those named (an id, or the start of one)
//   node docs/ux-flows/agente/run.mjs --no-docs ...   screenshots only
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PREVIEW_URL, calls, launch, open, root } from './harness.mjs';
import { flowPage, indexPage } from './pagine.mjs';

const args = process.argv.slice(2);
const writeDocs = !args.includes('--no-docs');
const wanted = args.filter((arg) => !arg.startsWith('--'));

const files = fs.readdirSync(path.join(import.meta.dirname, 'flussi')).filter((name) => name.endsWith('.mjs')).sort();
const flows = [];
for (const file of files) {
  const module = await import(pathToFileURL(path.join(import.meta.dirname, 'flussi', file)));
  // `helpers`: the functions of the file that its steps call, printed in each page that uses them.
  flows.push(...module.default.map((flow) => ({ helpers: module.helpers, ...flow })));
}
const ids = new Set();
for (const flow of flows) {
  if (ids.has(flow.id)) throw new Error(`two flows are called ${flow.id}`);
  ids.add(flow.id);
}
const chosen = wanted.length ? flows.filter((flow) => wanted.some((id) => flow.id.startsWith(id))) : flows;
if (!chosen.length) throw new Error(`no flow matches ${wanted.join(', ')}`);

// The preview must answer before any flow wipes its screenshots.
try {
  await fetch(PREVIEW_URL);
} catch {
  console.error(`The preview does not answer at ${PREVIEW_URL}: start it first (docs/ux-flows/riprodurre.md).`);
  process.exit(1);
}

const slug = (index, step) => `${String(index + 1).padStart(2, '0')}-${step.shot}.png`;
const browser = await launch();
const failed = [];
for (const flow of chosen) {
  const dir = path.join(root, 'screenshot', flow.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const errors = [];
  // What each step asked the backend: written beside the step in the flow's page.
  const asked = [];
  let context;
  let page;
  try {
    ({ context, page } = await open(browser, flow));
    page.on('pageerror', (error) => errors.push(error.message));
    for (const [index, step] of flow.steps.entries()) {
      const before = (await calls(page)).length;
      await step.run(page);
      // The pointer leaves the page, so no tooltip or hover state is in the picture (`keepPointer`: a submenu opened by hovering).
      if (!step.keepPointer) await page.mouse.move(0, 0);
      await page.waitForTimeout(step.settle ?? 300);
      asked.push([...new Set((await calls(page)).slice(before))]);
      if (step.shot) await page.screenshot({ path: path.join(dir, slug(index, step)) });
    }
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
    if (writeDocs) fs.writeFileSync(path.join(root, 'flussi', `${flow.id}.md`), flowPage(flow, asked, slug));
    console.log(`ok   ${flow.id}`);
  } catch (error) {
    failed.push(flow.id);
    console.error(`FAIL ${flow.id} (step ${asked.length + 1}): ${error.message.split('\n').slice(0, 6).join('\n     ')}`);
    if (process.env.QAMILLE_FLOW_DEBUG && page) {
      await page.screenshot({ path: path.join(dir, 'FAILED.png') });
      console.error((await page.locator(process.env.QAMILLE_FLOW_DEBUG).first().ariaSnapshot().catch((e) => e.message)).slice(0, 5000));
    }
  }
  await context?.close();
}
await browser.close();
if (writeDocs) fs.writeFileSync(path.join(root, 'README.md'), indexPage(flows));
if (failed.length) {
  console.error(`${failed.length} failed: ${failed.join(', ')}`);
  process.exit(1);
}
