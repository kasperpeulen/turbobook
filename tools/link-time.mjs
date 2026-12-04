// How long the manager takes to link: the host's manager, linked from scratch a few times into a
// temporary folder, with the same code and the same Vite as the dev server and the static build.
// Usage: node tools/link-time.mjs [runs] [extra addon definition file ...]
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repo = path.join(import.meta.dirname, '..');
const { link } = await import(path.join(repo, 'packages/turbobook/plugin/link.ts'));
const { addonFile, clientEntryModule, collectRoutes, serverEntryModule } = await import(path.join(repo, 'packages/turbobook/plugin/routes.ts'));
const { version } = await import(path.join(repo, 'packages/turbobook/node_modules/vite/dist/node/index.js'));

const [runs = '5', ...extra] = process.argv.slice(2);
const root = path.join(repo, 'host');
const addons = ['turbobook-addon-controls', 'turbobook-addon-actions', 'turbobook-addon-docs', '../outside-addon/addon.ts', ...extra.map((file) => path.relative(root, path.resolve(file)).replace(/^(?!\.)/, './'))];
const routes = await collectRoutes(root, addons);
const times = [];
let out;
for (let run = 0; run < Number(runs); run++) {
  const workDir = mkdtempSync(path.join(tmpdir(), 'turbobook-link-'));
  const started = performance.now();
  const linked = await link({
    pkgDir: path.join(repo, 'packages/turbobook'),
    workDir,
    outDir: path.join(workDir, 'client'),
    client: clientEntryModule(routes),
    server: serverEntryModule(routes, ''),
    sources: addons.map((addon) => path.dirname(addonFile(root, addon))),
    base: '',
  });
  await linked.server();
  times.push(Math.round(performance.now() - started));
  const files = readdirSync(path.join(workDir, 'client/assets'));
  out = { files: files.length, clientKB: Math.round(files.reduce((sum, file) => sum + statSync(path.join(workDir, 'client/assets', file)).size, 0) / 1000), serverKB: Math.round(statSync(path.join(workDir, 'server/server.mjs')).size / 1000) };
  rmSync(workDir, { recursive: true });
}
// The first run also loads Vite, Rolldown and Tailwind into the process.
console.log(JSON.stringify({ vite: version, linkMs: { first: times[0], rest: times.slice(1).sort((a, b) => a - b) }, ...out }));
