// Brings Sigrid (@acaprino/sigrid, the design system) into desktop/vendor/sigrid/, after checking every file
// of the package against its provenance.json. Output is generated and ignored by git.
// Qamille always takes the latest release of the Sigrid repository's main branch, with no pin of its own:
//   the latest GitHub release of acaprino/sigrid, used only when its tag is on main (public, plain HTTPS),
//   cached in desktop/.cache/sigrid (a release is refused unless its tag is v<version of its provenance.json>, and a
//   cached release that fails its checks is deleted from the cache, so the next run downloads it again);
//   SIGRID_DIR, when set, takes its place: a checkout of Sigrid, where `npm run release -- --skip-test`
//   builds the package (to try changes that are not released yet);
//   without the network the copy already in vendor/sigrid stays, if it still matches its own provenance.json.
// The copy is replaced without ever being lost: the new one is written to vendor/sigrid.part, the old one is renamed
// to vendor/sigrid.old, the new one is renamed into place, and the old one is deleted last. If a sync stops half-way,
// the next one puts vendor/sigrid.old back.
// Sigrid's LICENSE, THIRD_PARTY.md (which also lists what Sigrid bundles) and provenance.json are copied to
// public/sigrid-licenses/ (generated, ignored by git), so they travel in the exe; a package without them is refused.
// Sigrid's own files import the libraries it is built on (the `dependencies` of its package.json: Ark UI, Motion,
// TipTap...) and leave them to the app's bundler. They are installed beside the copy, in vendor/sigrid/node_modules,
// where Vite and TypeScript find them from Sigrid's files: Qamille itself names none of them. They are installed
// again only when the list changes (a stamp in that folder holds its SHA-256).
// The official repository is the only source. It runs in predev and prebuild, after artcraft:sync, and in CI: Qamille
// reaches vendor/sigrid through an alias (vite.config.ts, tsconfig.json), and without it the build stops.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isPlainFileName, latestMainRelease, untar } from './github-release.mjs';
import { renameRetrying, replaceGeneratedDirectory, restoreGeneratedDirectory } from './generated-directory.mjs';

export { renameRetrying };

export const SIGRID_REPO = 'acaprino/sigrid';
const SIGRID_PACKAGE = '@acaprino/sigrid';
// Sigrid tags its releases <prefix><version> (tagPrefix in its .github/release.json): v1.2.3.
const SIGRID_TAG_PREFIX = 'v';
// A peer pinned to one version (as opposed to a range such as "^18.0.0 || ^19.0.0" or "*"): "1.2.3", and also
// "=1.2.3" and "v1.2.3", which npm reads the same way (`bare` takes the prefix off).
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const bare = (spec) => String(spec).trim().replace(/^=?\s*v?/, '');
// On Windows npm is npm.cmd, which Node runs only through a shell; the command line is fixed words.
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
// The folder of Sigrid's libraries inside the copy, and the stamp in it: the SHA-256 of the list they were installed from.
const LIBRARIES = 'node_modules';
const LIBRARIES_STAMP = '.sigrid-dependencies';
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

// Every file under `dir` as a forward-slash path relative to it. The package comes off the network, so anything
// that is not a plain file or folder (a link) is refused.
function filesOf(dir, prefix = '') {
  const found = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    // The libraries installed beside the copy are not part of the package (a new package that brings the folder is refused).
    if (path === LIBRARIES) continue;
    if (entry.isDirectory()) found.push(...filesOf(dir, path));
    else if (entry.isFile()) found.push(path);
    else throw new Error(`${path} is not a plain file`);
  }
  return found;
}

// Checks the unpacked package in `dir` against its provenance.json: the same files, with the same SHA-256, no more
// and no fewer. Returns { provenance, problems }: what is wrong with the package, an empty list when it is good.
// It serves a new package and the copy already in vendor/sigrid alike.
function inspect(dir) {
  const file = join(dir, 'provenance.json');
  if (!existsSync(file)) return { provenance: null, problems: ['no provenance.json'] };
  let provenance;
  try {
    provenance = readJson(file);
  } catch (error) {
    return { provenance: null, problems: [`provenance.json cannot be read (${error.message})`] };
  }
  if (provenance?.package !== SIGRID_PACKAGE) return { provenance, problems: [`the package is ${JSON.stringify(provenance?.package)}, not ${SIGRID_PACKAGE}`] };
  const listed = provenance.files;
  if (!listed || typeof listed !== 'object' || typeof provenance.commit !== 'string') return { provenance, problems: ['provenance.json lacks files or commit'] };
  let present;
  try {
    present = new Set(filesOf(dir).filter((path) => path !== 'provenance.json'));
  } catch (error) {
    return { provenance, problems: [error.message] };
  }
  const problems = [
    ...[...present].filter((path) => !Object.hasOwn(listed, path)).map((path) => `${path} is not in provenance.json`),
    ...Object.keys(listed).filter((path) => !present.has(path)).map((path) => `${path} is listed in provenance.json but missing`),
    ...[...present].filter((path) => Object.hasOwn(listed, path) && listed[path] !== sha256(join(dir, path))).map((path) => `${path} does not match provenance.json`),
  ];
  return { provenance, problems };
}

// A new package that fails the check is an error. Returns its provenance. `tag` is the tag of the release the package
// came from (none for a package built in SIGRID_DIR): the release of tag v1.2.3 must hold version 1.2.3, or a package
// uploaded to the wrong release would be synced under that tag.
function verify(dir, tag) {
  if (existsSync(join(dir, LIBRARIES))) throw new Error(`sigrid: the package brings a ${LIBRARIES} folder of its own, which provenance.json cannot vouch for.`);
  const { provenance, problems } = inspect(dir);
  if (problems.length) throw new Error(`sigrid: the package fails its checks against provenance.json. Rebuild or download it again.\n  ${problems.join('\n  ')}`);
  const version = typeof provenance.version === 'string' ? provenance.version : null;
  if (tag !== undefined && (version === null || tag !== `${SIGRID_TAG_PREFIX}${version}`)) {
    const belongs = version === null ? '' : `, which is the tag ${SIGRID_TAG_PREFIX}${version}`;
    throw new Error(`sigrid: the release ${tag} holds a package whose provenance.json says version ${JSON.stringify(version)}${belongs}. A package was uploaded to the wrong release.`);
  }
  requireNotices(provenance);
  return provenance;
}

// The notices the exe carries (public/sigrid-licenses): Sigrid's licence, and THIRD_PARTY.md, which also lists the
// libraries Sigrid bundles. A package (checked: its files are those of its provenance.json) that lacks one is refused.
const NOTICES = ['LICENSE', 'THIRD_PARTY.md'];
function requireNotices(provenance) {
  for (const name of NOTICES) {
    if (!Object.hasOwn(provenance.files, name)) throw new Error(`sigrid: the package has no ${name}, and the exe must carry Sigrid's licence and third-party notices (public/sigrid-licenses).`);
  }
}

// Copies the notices and provenance.json of vendor/sigrid to public/sigrid-licenses, which Vite puts in the build.
// The folder is written again at every sync, so a notice that a newer release no longer has does not stay.
function writeLicences(desktop) {
  const from = join(desktop, 'vendor', 'sigrid');
  const to = join(desktop, 'public', 'sigrid-licenses');
  const staging = join(desktop, 'vendor', 'sigrid-licenses');
  restoreGeneratedDirectory(to, staging);
  replaceGeneratedDirectory(to, (part) => {
    mkdirSync(part, { recursive: true });
    for (const name of [...NOTICES, 'provenance.json']) cpSync(join(from, name), join(part, name));
  }, { staging });
}

// A release from the cache that fails its checks is taken out of the cache: its .complete marker was written before the
// checks, so without this the next run would trust it and never download it again. Returns the sentence that says so
// (nothing when the package did not come from the cache).
function dropCached(cached, tag) {
  if (!cached) return '';
  try {
    rmSync(cached, { recursive: true, force: true });
  } catch (error) {
    return `\n  The cached copy of ${tag} could not be removed (${error.message}); delete ${cached} by hand.`;
  }
  return `\n  The cached copy of ${tag} was removed, so the next run downloads it again.`;
}

// Sigrid's peerDependencies that Qamille also declares. A peer pinned to an exact version must be the version
// Qamille has, or Sigrid would run on another copy of it than it was built for; a range is only reported.
function checkPeers(dir, desktop, log) {
  const peers = readJson(join(dir, 'package.json')).peerDependencies ?? {};
  const own = readJson(join(desktop, 'package.json'));
  const have = { ...own.devDependencies, ...own.dependencies };
  const mismatches = [];
  for (const [name, spec] of Object.entries(peers)) {
    if (!Object.hasOwn(have, name)) continue;
    if (!EXACT_VERSION.test(bare(spec))) log(`sigrid: peer ${name} ${spec} is a range, not enforced (Qamille has ${have[name]})`);
    else if (bare(have[name]) !== bare(spec)) mismatches.push(`peer ${name} is exactly ${spec} in Sigrid, but Qamille has ${have[name]}`);
  }
  if (mismatches.length) throw new Error(`sigrid: ${mismatches.join('; ')}. Align desktop/package.json with Sigrid, or Sigrid with Qamille.`);
}

// The list of libraries the package in `dir` asks for, as one SHA-256; '' when it asks for none.
function librariesWanted(dir) {
  const wanted = Object.entries(readJson(join(dir, 'package.json')).dependencies ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
  return wanted.length ? createHash('sha256').update(JSON.stringify(wanted)).digest('hex') : '';
}
const librariesInstalled = (dir) => {
  const stamp = join(dir, LIBRARIES, LIBRARIES_STAMP);
  return existsSync(stamp) ? readFileSync(stamp, 'utf8') : null;
};

// The libraries already installed for the same list go with the new copy, so a sync that changes nothing installs nothing.
export function replaceVendor(dir, desktop, rename = renameRetrying, log = console.log, libraries = npmInstall) {
  const target = join(desktop, 'vendor', 'sigrid');
  replaceGeneratedDirectory(target, (part) => {
    cpSync(dir, part, { recursive: true });
    const wanted = librariesWanted(dir);
    if (wanted && librariesInstalled(target) === wanted) {
      cpSync(join(target, LIBRARIES), join(part, LIBRARIES), { recursive: true, verbatimSymlinks: true });
    }
    installLibraries(part, log, libraries);
  }, { rename });
}

// Only what the package runs on: no development or peer packages (React is Qamille's one copy), no install scripts,
// and no lockfile written into the copy, whose files are those of provenance.json.
function npmInstall(dir) {
  execSync(`${NPM} install --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund --no-package-lock`, { cwd: dir, stdio: 'inherit' });
}

// Installs the libraries of the copy in vendor/sigrid, unless those of the same list are there already.
function installLibraries(dir, log, run) {
  const wanted = librariesWanted(dir);
  if (!wanted || librariesInstalled(dir) === wanted) return;
  log(`sigrid: installing its libraries in vendor/sigrid/${LIBRARIES}`);
  rmSync(join(dir, LIBRARIES), { recursive: true, force: true });
  try {
    run(dir);
  } catch (error) {
    const how = typeof error.status === 'number' ? `exit code ${error.status}` : error.message;
    throw new Error(`sigrid: its libraries could not be installed in vendor/sigrid/${LIBRARIES} (${how}). Check the network and run npm run sigrid:sync again.`);
  }
  // npm also brings what those libraries ask of the app (React, with its types): Qamille has its own copy of each, one
  // step up, and a second one beside Sigrid would be another React for TypeScript and for the bundler.
  for (const name of [...Object.keys(readJson(join(dir, 'package.json')).peerDependencies ?? {}), 'csstype']) {
    for (const copy of [name, `@types/${name}`]) rmSync(join(dir, LIBRARIES, copy), { recursive: true, force: true });
  }
  writeFileSync(join(dir, LIBRARIES, LIBRARIES_STAMP), wanted);
}

function restoreInterrupted(desktop, log) {
  if (restoreGeneratedDirectory(join(desktop, 'vendor', 'sigrid'))) {
    log('sigrid: vendor/sigrid was missing, the previous copy of an interrupted sync is back');
  }
}

// Builds the package in a checkout of Sigrid and unpacks it into `into`. The checkout's own release script writes
// release/: the .tgz and the manifest that gives its SHA-256.
function buildLocal(source, into, log) {
  if (!existsSync(join(source, 'package.json'))) throw new Error(`sigrid: SIGRID_DIR ${source} is not a checkout of Sigrid (no package.json)`);
  log(`sigrid: building the package in ${source} (npm run release -- --skip-test)`);
  try {
    execSync(`${NPM} run release -- --skip-test`, { cwd: source, stdio: 'inherit' });
  } catch (error) {
    const how = typeof error.status === 'number' ? `exit code ${error.status}` : error.message;
    throw new Error(`sigrid: npm run release -- --skip-test failed in SIGRID_DIR ${source} (${how})`);
  }
  const releaseDir = join(source, 'release');
  if (!existsSync(join(releaseDir, 'manifest.json'))) throw new Error(`sigrid: npm run release left no release/manifest.json in SIGRID_DIR ${source}`);
  const manifest = readJson(join(releaseDir, 'manifest.json'));
  const pkg = manifest.packages?.find((p) => p.name === SIGRID_PACKAGE);
  if (!pkg) throw new Error(`sigrid: ${join(releaseDir, 'manifest.json')} does not list ${SIGRID_PACKAGE}`);
  if (!isPlainFileName(pkg.file)) throw new Error(`sigrid: the manifest lists ${JSON.stringify(pkg.file)}, which is not a plain file name`);
  const file = join(releaseDir, pkg.file);
  if (sha256(file) !== pkg.sha256) throw new Error(`sigrid: ${pkg.file}: SHA-256 differs from the manifest`);
  rmSync(into, { recursive: true, force: true });
  untar(file, into);
}

// Verifies the package of `release` ({ tag, dir, cached }: `dir` is the unpacked package, null when there is none; `cached`
// is the folder of that release in the cache, when it came from there), checks its peers and puts it in vendor/sigrid.
// Nothing is touched before the package and its peers are good. A cached release that fails its checks is removed from
// the cache. Without a package the copy in vendor/sigrid stays, but only if it is whole: it is checked against its own
// provenance.json, like a new one.
function install(release, desktop, log, libraries) {
  const { dir, tag, cached } = release ?? {};
  if (!dir) {
    const advice = `Check the network (the latest release of ${SIGRID_REPO}'s main), or set SIGRID_DIR to a checkout of Sigrid.`;
    const kept = join(desktop, 'vendor', 'sigrid');
    if (!existsSync(kept)) throw new Error(`sigrid: no release of ${SIGRID_REPO}'s main reachable and no copy in vendor/sigrid. ${advice}`);
    const { provenance: keptProvenance, problems } = inspect(kept);
    if (problems.length) throw new Error(`sigrid: no release of ${SIGRID_REPO}'s main reachable, and the copy in vendor/sigrid fails its checks against provenance.json. ${advice}\n  ${problems.join('\n  ')}`);
    requireNotices(keptProvenance);
    const wanted = librariesWanted(kept);
    if (wanted && librariesInstalled(kept) !== wanted) replaceVendor(kept, desktop, renameRetrying, log, libraries);
    writeLicences(desktop);
    log("sigrid: no release of Sigrid's main reachable, keeping the existing copy");
    return;
  }
  let provenance;
  try {
    provenance = verify(dir, tag);
  } catch (error) {
    error.message += dropCached(cached, tag);
    throw error;
  }
  checkPeers(dir, desktop, log);
  replaceVendor(dir, desktop, renameRetrying, log, libraries);
  writeLicences(desktop);
  log(`sigrid: ${tag ?? `v${provenance.version}`} (${provenance.commit.slice(0, 7)}) synced`);
}

// desktop: Qamille's desktop folder. release: { tag, dir, cached }, the latest release of Sigrid's main already
// downloaded, `dir` being the unpacked package (null when there is none) and `cached` the cache folder of the release
// (removed when the package fails its checks; optional). source: a checkout of Sigrid; it wins
// over `release`: its package is built there and takes the release's place. libraries(dir): installs the package's
// libraries in dir/node_modules (npm; the tests replace it).
export async function syncSigrid({ desktop, release = null, source = null, log = console.log, libraries = npmInstall }) {
  restoreInterrupted(desktop, log);
  if (!source) return install(release, desktop, log, libraries);
  // The checkout's package is unpacked into a staging folder of its own, removed at the end.
  const staging = join(desktop, '.cache', 'sigrid-local');
  try {
    buildLocal(source, staging, log);
    install({ dir: staging }, desktop, log, libraries);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

// The latest release of Sigrid's main (see github-release.mjs), its one package unpacked into <cache>/<tag>/package/.
// Resolves to { tag, dir, cached } with dir the unpacked package and cached the release's folder in the cache, or null
// (no network, no release): syncSigrid then falls back to the copy it already has. `api` is where GitHub's API is; only
// the tests replace it.
export async function latestSigridRelease(cache, log = console.log, api) {
  const found = await latestMainRelease({
    repo: SIGRID_REPO,
    cache,
    label: 'sigrid',
    log,
    api,
    select: (manifest, tag) => [manifest.packages?.find((p) => p.name === SIGRID_PACKAGE) ?? (() => { throw new Error(`${SIGRID_PACKAGE} is not in the manifest of ${tag}`); })()],
    unpack: (file, part) => untar(file, join(part, 'package')),
  });
  return found && { tag: found.tag, dir: join(found.dir, 'package'), cached: found.dir };
}

// Command line: `npm run sigrid:sync`. A failure is reported and sets the exit code; the process is left to end by
// itself, because on Windows an uncaught error right after a request leaves Node aborting on exit (0xC0000409).
async function main() {
  const desktop = resolve(import.meta.dirname, '..');
  const explicit = process.env.SIGRID_DIR;
  const release = explicit ? null : await latestSigridRelease(join(desktop, '.cache', 'sigrid'));
  await syncSigrid({ desktop, release, source: explicit ? resolve(explicit) : null });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
