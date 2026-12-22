// Every page, button and function of the real program, one after the other, against a Google that runs on this
// computer (support/fake-google): what is checked is what Google holds afterwards, not what the screen says.
// Only on GitHub Actions (Windows): `npm run test:live [area …]`, or `npm run test:live -- --part=2/4` for one of the
// PARTS the release runs side by side. The first step of «accesso» always runs.
import fs from 'node:fs/promises';
import { delay, out, startLive } from './support/live-app.mjs';
import { seed } from './live/dati.mjs';

const AREAS = ['accesso', 'posta', 'scrittura', 'calendario', 'contatti', 'ricerca', 'impostazioni', 'assistente', 'riunioni', 'riavvio', 'lento'];
// Each part takes about as long as the others.
const PARTS = [['accesso', 'posta'], ['scrittura', 'ricerca'], ['impostazioni', 'assistente', 'riunioni'], ['calendario', 'contatti', 'riavvio', 'lento']];
if (`${PARTS.flat().sort()}` !== `${[...AREAS].sort()}`) throw new Error('PARTS must hold every area once');
const part = /^--part=(\d+)\/(\d+)$/.exec(process.argv[2] ?? '');
if (part && (Number(part[2]) !== PARTS.length || !PARTS[part[1] - 1])) throw new Error(`There are ${PARTS.length} parts, not ${part[0]}`);
const asked = part ? PARTS[part[1] - 1] : process.argv.slice(2);
for (const name of asked) if (!AREAS.includes(name)) throw new Error(`No area is called ${name}: ${AREAS.join(', ')}`);

await fs.mkdir(out, { recursive: true });
const app = await startLive(seed);
const failed = [];
const deadline = Date.now() + 60 * 60_000;
let passed = 0;
async function step(area, title, run) {
  const name = `${area} · ${title}`;
  const start = Date.now();
  const session = app.session;
  const pageErrors = session.pageErrors.length;
  const problems = app.google.problems.length;
  let late;
  try {
    await Promise.race([run(app), new Promise((_, reject) => { late = setTimeout(() => reject(new Error('the step took more than 3 minutes')), 180_000); })]);
    // An exception in the page, or a request the fake Google does not know, is a failure whatever the screen shows.
    const broken = [...session.pageErrors.slice(pageErrors), ...(app.session === session ? [] : app.session.pageErrors), ...app.google.problems.slice(problems)];
    if (broken.length) throw new Error(broken.join('\n'));
    passed++;
    console.log(`PASS ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (error) {
    failed.push(name);
    console.log(`FAIL ${name}\n     ${String(error.stack ?? error).split('\n').slice(0, 12).join('\n     ')}`);
    await app.evidence(`${String(failed.length).padStart(2, '0')}-${name.replace(/[^\p{L}\p{N}]+/gu, '-')}`);
  } finally { clearTimeout(late); }
  await app.settle();
}
try {
  for (const area of AREAS) {
    const steps = (await import(`./live/${area}.mjs`)).default;
    const chosen = !asked.length || asked.includes(area) ? steps : area === 'accesso' ? steps.slice(0, 1) : [];
    for (const [title, run] of chosen) {
      if (Date.now() > deadline) { failed.push(`${area} · ${title} (not run: out of time)`); continue; }
      await step(area, title, run);
      if (!passed) throw new Error('without the first sign-in nothing else can be tested');
    }
  }
} finally {
  await app.stop();
  await delay(500);
}
console.log(`\n${passed} passed, ${failed.length} failed${failed.map((name) => `\n  ${name}`).join('')}`);
process.exit(failed.length ? 1 : 0);
