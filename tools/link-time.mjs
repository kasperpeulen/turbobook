// How long the manager takes to link: the host's manager, linked from scratch a few times into a
// temporary folder, with the same code and the same Vite as the dev server and the static build.
// Usage: node tools/link-time.mjs [runs] [extra addon definition file ...]
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repo = path.join(import.meta.dirname, '..');
const { link } = await import(path.join(repo, 'packages/sb/plugin/link.ts'));
const { addonFile, clientEntryModule, collectAddons, serverEntryModule } = await import(path.join(repo, 'packages/sb/plugin/routes.ts'));
const { version } = await import(path.join(repo, 'packages/sb/node_modules/vite/dist/node/index.js'));

const [runs = '5', ...extra] = process.argv.slice(2);
const root = path.join(repo, 'host');
// The addons of host/vite.config.ts.
const addons = ['sb-addon-controls', 'sb-addon-actions', 'sb-addon-interactions', 'sb-addon-docs', 'sb-addon-outline', 'sb-addon-a11y', '../outside-addon/addon.ts', ...extra.map((file) => path.relative(root, path.resolve(file)).replace(/^(?!\.)/, './'))];
const routes = await collectAddons(root, addons);
const times = [];
let out;
for (let run = 0; run < Number(runs); run++) {
  const workDir = mkdtempSync(path.join(tmpdir(), 'sb-link-'));
  const started = performance.now();
  const linked = await link({
    pkgDir: path.join(repo, 'packages/sb'),
    workDir,
    outDir: path.join(workDir, 'client'),
    client: clientEntryModule(routes),
    server: serverEntryModule(routes, ''),
    sources: addons.map((addon) => path.dirname(addonFile(root, addon))),
    base: '',
    // The server's module is imported, which is part of a link. Nothing is asked of it.
    start: (serve) => serve,
  });
  await linked.server();
  times.push(Math.round(performance.now() - started));
  const files = readdirSync(path.join(workDir, 'client/assets'));
  out = { files: files.length, clientKB: Math.round(files.reduce((sum, file) => sum + statSync(path.join(workDir, 'client/assets', file)).size, 0) / 1000), serverKB: Math.round(statSync(path.join(workDir, 'server/server.mjs')).size / 1000) };
  rmSync(workDir, { recursive: true });
}
// The first run also loads Vite, Rolldown and Tailwind into the process.
console.log(JSON.stringify({ vite: version, linkMs: { first: times[0], rest: times.slice(1).sort((a, b) => a - b) }, ...out }));
