// Keep the verified engine code, licences and provenance in a single generated tree.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ARTCRAFT_ENGINES, latestArtcraftRelease } from './artcraft-github.mjs';
import { isPlainFileName } from './github-release.mjs';
import { replaceGeneratedDirectory, restoreGeneratedDirectory } from './generated-directory.mjs';

const provenanceName = 'provenance.json';
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

export function isEngineCode(name, engine) {
  return [`${engine}.js`, `${engine}.d.ts`, `${engine}_bg.wasm`, `${engine}_bg.wasm.d.ts`].includes(name);
}

// Provenance uses forward slashes even on Windows. Only notices under licenses/ may be nested.
function collectFiles(engine, dir, files, prefix = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = prefix + entry.name;
    const path = join(dir, entry.name);
    if (!isPlainFileName(entry.name) || /[\\:]/.test(entry.name) || files.has(name)) {
      throw new Error(`${engine}: invalid or duplicate file ${name}`);
    }
    if (entry.isDirectory() && (prefix || entry.name === 'licenses')) collectFiles(engine, path, files, name + '/');
    else if (entry.isFile()) files.set(name, path);
    else throw new Error(`${engine}: invalid file ${name}`);
  }
}

// For the one-time migration of older offline installs, code and notices come from two directories.
export function verifiedFiles(engine, directories) {
  const files = new Map();
  for (const dir of new Set(directories)) collectFiles(engine, dir, files);
  const manifest = files.get(provenanceName);
  if (!manifest) throw new Error(`${engine}: missing ${provenanceName}`);
  const provenance = JSON.parse(readFileSync(manifest, 'utf8'));
  if (provenance.schemaVersion !== 1 || provenance.engine !== engine || typeof provenance.tag !== 'string'
    || !/^[a-f0-9]{40}$/.test(provenance.commit) || !provenance.files || typeof provenance.files !== 'object') {
    throw new Error(`${engine}: invalid ${provenanceName}`);
  }
  const hashes = provenance.files;
  for (const name of [`${engine}.js`, `${engine}.d.ts`, `${engine}_bg.wasm`]) {
    if (!Object.hasOwn(hashes, name)) throw new Error(`${engine}: ${name} is missing from provenance`);
  }
  for (const name of Object.keys(hashes)) {
    if (name === provenanceName || !files.has(name)) {
      throw new Error(`${engine}: invalid or missing file named by provenance: ${name}`);
    }
  }
  for (const [name, path] of files) {
    if (name !== provenanceName && (!Object.hasOwn(hashes, name) || sha256(path) !== hashes[name])) {
      throw new Error(`${engine}: ${name} does not match ${provenanceName}`);
    }
  }
  return { files, provenance };
}

export function syncArtcraft({ desktop, release, source, engines = ARTCRAFT_ENGINES, log = console.log }) {
  if (engines.some((engine) => !ARTCRAFT_ENGINES.includes(engine))) throw new Error('artcraft-web: unknown engine');
  const target = join(desktop, 'src', 'vendor', 'artcraft');
  const legacy = join(desktop, 'public', 'artcraft-licenses');
  const sourceRoot = source ? join(source, 'dist') : release?.dir;
  if (restoreGeneratedDirectory(target)) log('artcraft-web: restored the previous engine set after an interrupted sync');
  const selected = ARTCRAFT_ENGINES.map((engine) => {
    const replacing = Boolean(sourceRoot && engines.includes(engine));
    const dir = join(replacing ? sourceRoot : target, engine);
    const migrating = !replacing && !existsSync(join(dir, provenanceName));
    const { files, provenance } = verifiedFiles(engine, migrating ? [dir, join(legacy, engine)] : [dir]);
    const pinFile = replacing && source && join(source, 'pins', `${engine}.json`);
    if (pinFile && existsSync(pinFile)) {
      const pin = JSON.parse(readFileSync(pinFile, 'utf8'));
      if (pin.commit !== provenance.commit) log(`${engine}: artcraft-web pins ${pin.tag} but its latest build is ${provenance.tag}`);
    }
    return { engine, files, provenance, replacing, migrating };
  });
  if (selected.some(({ replacing, migrating }) => replacing || migrating)) {
    replaceGeneratedDirectory(target, (part) => {
      for (const { engine, files } of selected) {
        const into = join(part, engine);
        for (const [name, path] of files) {
          const destination = join(into, name);
          mkdirSync(dirname(destination), { recursive: true });
          copyFileSync(path, destination);
        }
        verifiedFiles(engine, [into]);
      }
    });
  }
  // Vite emits notices from the same verified tree as the code. Remove the older public copy now
  // that the replacement can be read, so it cannot contribute stale third-party notices to dist.
  rmSync(legacy, { recursive: true, force: true });
  for (const { engine, provenance, replacing } of selected) {
    log(replacing ? `${engine}: ${provenance.tag} (${provenance.commit.slice(0, 7)}) synced`
      : `${engine}: keeping the verified ${provenance.tag} copy`);
  }
}

async function main() {
  const desktop = resolve(import.meta.dirname, '..');
  const source = process.env.ARTCRAFT_WEB_DIR ? resolve(process.env.ARTCRAFT_WEB_DIR) : null;
  const release = source ? null : await latestArtcraftRelease(join(desktop, '.cache', 'artcraft-web'));
  syncArtcraft({ desktop, release, source, engines: process.argv.length > 2 ? process.argv.slice(2) : ARTCRAFT_ENGINES });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`artcraft-web: ${error.message}`);
    process.exitCode = 1;
  });
}
