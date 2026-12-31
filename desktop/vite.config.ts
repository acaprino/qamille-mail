import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARTCRAFT_ENGINES } from './scripts/artcraft-github.mjs';
import { isEngineCode, verifiedFiles } from './scripts/sync-artcraft.mjs';

// Sigrid is the copy `npm run sigrid:sync` (predev, prebuild) puts in vendor/sigrid, never an npm package: the alias
// reaches its entry on the exact name, and React stays Qamille's one copy. Without the copy nothing starts, so a dev
// server or a build never goes ahead without Sigrid (AGENTS.md, «Sigrid»).
const sigrid = (path: string) => fileURLToPath(new URL(`./vendor/sigrid/${path}`, import.meta.url));
if (!existsSync(sigrid('provenance.json'))) {
  throw new Error('Sigrid manca: `npm run sigrid:sync` in `desktop/`. (Sigrid is missing: run `npm run sigrid:sync` in `desktop/`.)');
}

function vendorAssets(): Plugin {
  const artcraft = fileURLToPath(new URL('./src/vendor/artcraft', import.meta.url));
  const notices = fileURLToPath(new URL('./public/sigrid-licenses', import.meta.url));
  const inputs = [sigrid('provenance.json'), ...ARTCRAFT_ENGINES.map((engine) => join(artcraft, engine, 'provenance.json'))];
  const snapshot = () => {
    for (const name of ['LICENSE', 'THIRD_PARTY.md', 'provenance.json']) {
      if (!existsSync(join(notices, name)) || !readFileSync(sigrid(name)).equals(readFileSync(join(notices, name)))) {
        throw new Error(`Sigrid notices do not match the synced package (${name}). Run npm run sigrid:sync before building.`);
      }
    }
    return Object.fromEntries(inputs.map((path, index) => {
      const bytes = readFileSync(path);
      const data = JSON.parse(bytes.toString('utf8'));
      return [index === 0 ? 'sigrid' : ARTCRAFT_ENGINES[index - 1], {
        version: data.version ?? data.tag,
        commit: data.commit,
        provenanceSha256: createHash('sha256').update(bytes).digest('hex'),
      }];
    }));
  };
  let receipt: string;
  return {
    name: 'qamille-vendor-assets',
    apply: 'build',
    buildStart() {
      receipt = JSON.stringify(snapshot(), null, 2);
    },
    generateBundle() {
      if (receipt !== JSON.stringify(snapshot(), null, 2)) this.error('The verified vendor inputs changed during this build. Retry after sync finishes.');
      for (const engine of ARTCRAFT_ENGINES) {
        const directory = join(artcraft, engine);
        for (const [name, path] of verifiedFiles(engine, [directory]).files) {
          if (isEngineCode(name, engine)) continue;
          this.emitFile({ type: 'asset', fileName: `artcraft-licenses/${engine}/${name}`, source: readFileSync(path) });
        }
      }
      this.emitFile({ type: 'asset', fileName: 'qamille-vendors.json', source: `${receipt}\n` });
      console.log(`Qamille vendor inputs:\n${receipt}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), vendorAssets()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  resolve: {
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      { find: /^@acaprino\/sigrid$/, replacement: sigrid('dist/index.js') },
      // Sigrid 6 has an entry for each level (primitives, components, layout, assemblies) and for the heavier assemblies.
      { find: /^@acaprino\/sigrid\/([a-z-]+)$/, replacement: sigrid('dist/$1.js') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  build: {
    target: 'es2022',
    // The meeting reminder chip has its own window and page.
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        reminder: fileURLToPath(new URL('./reminder.html', import.meta.url)),
      },
    },
  },
  envPrefix: ['VITE_'],
});
