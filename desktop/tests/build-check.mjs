// The production build, checked for what Qamille's own setup promises (docs/superpowers/plans/2026-11-22-qamille-su-sigrid.md):
//   - one copy of React: react and react-dom come from one node_modules folder (vite.config.ts dedupes them);
//   - Sigrid's licence, third-party notices and provenance travel with the build (sigrid-licenses/).
// What Sigrid's bundle holds and which cursors its CSS draws are Sigrid's to check; Qamille's own cursors are checked by
// tests/native-feel.mjs.
// The build is Vite's own, with vite.config.ts, written to a scratch folder under desktop/.cache (ignored by git) and
// removed at the end. It does not run prebuild: it builds on the copy of Sigrid already in vendor/sigrid.
//   node tests/build-check.mjs
import fs from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const vendor = path.join(desktop, 'vendor', 'sigrid');
const slash = (file) => file.replaceAll('\\', '/');

/** The node_modules folder and package of a module id, or null for the app's own code. The last node_modules wins. */
function packageOf(id) {
  const match = /^(.*\/node_modules\/)((?:@[^/]+\/)?[^/]+)\//.exec(slash(id).replace(/\?.*$/, ''));
  return match && { folder: match[1], name: match[2] };
}

const problems = [];
fs.mkdirSync(path.join(desktop, '.cache'), { recursive: true });
const outDir = fs.mkdtempSync(path.join(desktop, '.cache', 'build-check-'));
try {
  const { build } = await import('vite');
  const result = await build({
    root: desktop,
    configFile: path.join(desktop, 'vite.config.ts'),
    logLevel: 'error',
    build: { outDir, emptyOutDir: true, reportCompressedSize: false },
  });
  const chunks = (Array.isArray(result) ? result : [result]).flatMap((output) => output.output).filter((item) => item.type === 'chunk');

  // The node_modules folders react and react-dom come from, over every module that left code in the build: one.
  const folders = new Set();
  for (const chunk of chunks) {
    for (const [id, module] of Object.entries(chunk.modules)) {
      if (id.startsWith('\0') || !module.renderedLength) continue;
      const pkg = packageOf(id);
      if (pkg && (pkg.name === 'react' || pkg.name === 'react-dom')) folders.add(pkg.folder);
    }
  }
  const found = [...folders].map((folder) => path.relative(desktop, folder).replaceAll('\\', '/') || folder);
  if (found.length !== 1) problems.push(`React: ${found.length} copies, not one${found.length ? ` (${found.join(', ')})` : ''}`);
  else console.log(`React: one copy (${found[0]})`);

  // The notices of Sigrid, as sigrid:sync left them in public/sigrid-licenses.
  for (const name of ['LICENSE', 'THIRD_PARTY.md', 'provenance.json']) {
    const built = path.join(outDir, 'sigrid-licenses', name);
    if (!fs.existsSync(built)) problems.push(`sigrid-licenses/${name} is not in the build: npm run sigrid:sync`);
    else if (!fs.readFileSync(built).equals(fs.readFileSync(path.join(vendor, name)))) problems.push(`sigrid-licenses/${name} differs from vendor/sigrid/${name}: npm run sigrid:sync`);
  }
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\nFAIL ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} in the build`);
  process.exit(1);
}
console.log("PASS one copy of React, Sigrid's notices in the build");
