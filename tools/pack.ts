// The packages as a project installs them, in `dist/`: what pkg.pr.new publishes of every commit.
// Usage: pnpm node tools/pack.ts
//
// In the repository a package is its TypeScript source, and Node runs it as it is. Node does not do
// that for a file in `node_modules`, so a published package is the same files, in the same places,
// compiled: `plugin/index.ts` is `plugin/index.js` with `plugin/index.d.ts` next to it. Whatever finds
// a file from its own place finds it there too.
import { spawnSync } from 'node:child_process';
import { copyFile, glob, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const files = (pattern: string, cwd: string) =>
  Array.fromAsync(
    glob(pattern, { cwd, exclude: ['**/node_modules', '**/__screenshots__', '**/.turbobook'] }),
  );

await rm(dist, { recursive: true, force: true });
const { error, signal, stdout } = spawnSync('tsrs', ['-p', 'tsconfig.pack.json'], {
  cwd: root,
  encoding: 'utf8',
});
if (error || signal) throw error ?? new Error(`The compiler was stopped: ${signal}.`);
// A type that TypeScript cannot write down gets no `.d.ts`: those inferred from the routes of an API
// (Hono's), which only an addon with a panel or an endpoint of its own imports.
const errors = stdout.split('\n').filter((line) => /error TS(?!2883|5088)/.test(line));
if (errors.length > 0) throw new Error(errors.join('\n'));

// What is not TypeScript is there as it is: the stylesheets, the fonts, the manager's tsconfig.
for (const file of await files('*/{src,plugin}/**/*.{css,woff2}', path.join(root, 'packages'))) {
  await mkdir(path.dirname(path.join(dist, file)), { recursive: true });
  await copyFile(path.join(root, 'packages', file), path.join(dist, file));
}
await copyFile(
  path.join(root, 'packages/turbobook/tsconfig.link.json'),
  path.join(dist, 'turbobook/tsconfig.link.json'),
);

// A file of another runtime is named by its address (`new URL('./manager.tsx', import.meta.url)`).
// The compiler renames what an import names, and this the rest.
const compiled = await files('**/*.{js,jsx}', dist);
const nameOf = (source: string) => source.replace(/\.ts(x?)$/, '.js$1');
const isCompiled = (source: string) =>
  compiled.some((file) => file.endsWith(`/${nameOf(source).replace(/^(\.\.?\/)+/, '')}`));
for (const file of compiled) {
  const code = await readFile(path.join(dist, file), 'utf8');
  const renamed = code.replace(/(?<=(['"]))[\w./-]+\.tsx?(?=\1)/g, (source) =>
    isCompiled(source) ? nameOf(source) : source,
  );
  if (renamed !== code) await writeFile(path.join(dist, file), renamed);
}

for (const file of await files('*/package.json', path.join(root, 'packages'))) {
  const {
    private: _,
    devDependencies,
    ...manifest
  } = JSON.parse(await readFile(path.join(root, 'packages', file), 'utf8'));
  const at = (source: string) => path.join(dist, path.dirname(file), source);
  const has = await files('**/*.d.ts', path.join(dist, path.dirname(file)));
  for (const [entry, source] of Object.entries<string>(manifest.exports)) {
    if (!/\.tsx?$/.test(source)) continue;
    const types = source.replace(/\.tsx?$/, '.d.ts');
    manifest.exports[entry] = {
      ...(has.includes(path.normalize(types)) && { types }),
      default: nameOf(source),
    };
  }
  for (const name in manifest.bin) manifest.bin[name] = nameOf(manifest.bin[name]);
  // A package never brings another one of these: it is a peer, which the project installs at the same
  // commit. By this version, which npm does not have: its `turbobook` is another package.
  for (const name in manifest.peerDependencies)
    if (manifest.peerDependencies[name].startsWith('workspace:'))
      manifest.peerDependencies[name] = manifest.version;
  await writeFile(at('package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
