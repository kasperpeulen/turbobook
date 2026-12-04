// How long the manager takes to link: the host's manager, linked from scratch a few times into a
// temporary folder, with the same code and the same Vite as the dev server and the static build.
// Usage: node tools/link-time.ts [runs] [extra addon definition file ...]
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The plugin's own Vite: the root of the repository has none.
import { version } from '../packages/turbobook/node_modules/vite/dist/node/index.js';
import { link } from '../packages/turbobook/plugin/link.ts';
import { addonFile, clientEntryModule, collectAddons, serverEntryModule } from '../packages/turbobook/plugin/routes.ts';

const repo = path.join(import.meta.dirname, '..');

const [runs = '5', ...extra] = process.argv.slice(2);
const root = path.join(repo, 'host');
// The addons of `host/vite.config.ts`.
const addons = ['turbobook-addon-controls', 'turbobook-addon-actions', 'turbobook-addon-interactions', 'turbobook-addon-docs', 'turbobook-addon-outline', 'turbobook-addon-a11y', '../outside-addon/addon.ts', ...extra.map((file) => path.relative(root, path.resolve(file)).replace(/^(?!\.)/, './'))];
const found = await collectAddons(root, addons);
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
    sources: addons.map((addon) => path.dirname(addonFile(root, addon))),
    base: '',
    // Nothing is served here: the server's module is loaded, which is part of what a link takes.
    start: (exported: unknown) => exported,
  });
  await linked.server();
  times.push(Math.round(performance.now() - started));
  const files = readdirSync(path.join(workDir, 'client/assets'));
  out = { files: files.length, clientKB: Math.round(files.reduce((sum, file) => sum + statSync(path.join(workDir, 'client/assets', file)).size, 0) / 1000), serverKB: Math.round(statSync(path.join(workDir, 'server/server.mjs')).size / 1000) };
  rmSync(workDir, { recursive: true });
}
// The first run also loads Vite, Rolldown and Tailwind into the process.
console.log(JSON.stringify({ vite: version, linkMs: { first: times[0], rest: times.slice(1).sort((a, b) => a - b) }, ...out }));
