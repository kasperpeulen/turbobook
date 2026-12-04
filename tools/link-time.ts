// How long the manager takes to link: the host's manager, linked from scratch a few times into a
// temporary folder, with the same code and the same Vite as the dev server and the static build.
// Usage: node tools/link-time.ts [runs]
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import file from '../host/addons/file/addon.ts';
import a11y from '../packages/addon-a11y/addon.ts';
import outline from '../packages/addon-outline/addon.ts';
// The plugin's own Vite: the root of the repository has none.
import { version } from '../packages/turbobook/node_modules/vite/dist/node/index.js';
import {
  clientEntryModule,
  collectAddons,
  serverEntryModule,
} from '../packages/turbobook/plugin/addons.ts';
import { BUILT_IN } from '../packages/turbobook/plugin/builtin.ts';
import { link } from '../packages/turbobook/plugin/link.ts';

const repo = path.join(import.meta.dirname, '..');

const [runs = '5'] = process.argv.slice(2);
// The addons of `host/vite.config.ts`, after what is core.
const found = collectAddons([...BUILT_IN, outline(), a11y(), file()]);
const times: number[] = [];
let out: { files: number; clientKB: number; serverKB: number } | undefined;
for (let run = 0; run < Number(runs); run++) {
  const workDir = mkdtempSync(path.join(tmpdir(), 'turbobook-link-'));
  const started = performance.now();
  const linked = await link({
    pkgDir: path.join(repo, 'packages/turbobook'),
    workDir,
    outDir: path.join(workDir, 'client'),
    client: clientEntryModule(found),
    server: serverEntryModule(found, ''),
    sources: found.sources,
    base: '',
    // Nothing is served here: the server's module is loaded, which is part of what a link takes.
    start: (exported: unknown) => exported,
  });
  await linked.server();
  times.push(Math.round(performance.now() - started));
  const files = readdirSync(path.join(workDir, 'client/assets'));
  out = {
    files: files.length,
    clientKB: Math.round(
      files.reduce(
        (sum, file) => sum + statSync(path.join(workDir, 'client/assets', file)).size,
        0,
      ) / 1000,
    ),
    serverKB: Math.round(statSync(path.join(workDir, 'server/server.mjs')).size / 1000),
  };
  rmSync(workDir, { recursive: true });
}
// The first run also loads Vite, Rolldown and Tailwind into the process.
console.log(
  JSON.stringify({
    vite: version,
    linkMs: { first: times[0], rest: times.slice(1).sort((a, b) => a - b) },
    ...out,
  }),
);
