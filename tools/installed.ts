// A project that installed the packages: the example app on TanStack Start, copied out of the
// repository, with the packages as they are published. Its stories run, its static build is made, and
// its dev server is checked: only there does Vite serve the packages file by file.
// Usage: pnpm node tools/installed.ts turbobook@<url> @turbobook/react@<url> …
//        (a URL of pkg.pr.new, or `file:` and the path of a tarball)
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const example = path.join(import.meta.dirname, '../examples/tanstack-cloudflare');
const project = mkdtempSync(path.join(tmpdir(), 'turbobook-installed-'));
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, { cwd: project, stdio: 'inherit' });

cpSync(example, project, {
  recursive: true,
  filter: (file) => !['node_modules', 'turbobook-static'].includes(path.basename(file)),
});
// Not a member of this workspace, and what it installs may run its install scripts.
writeFileSync(
  path.join(project, 'pnpm-workspace.yaml'),
  'packages: []\nallowBuilds:\n  esbuild: true\n  sharp: true\n  workerd: true\n',
);
console.log(`The project: ${project}`);
run('pnpm', 'add', '--save-dev', ...process.argv.slice(2));
run('pnpm', 'exec', 'vitest', 'run');
run('pnpm', 'exec', 'vite', 'build', '--mode', 'turbobook');

const PORT = '6732';
const server = spawn(
  path.join(project, 'node_modules/.bin/vite'),
  ['--port', PORT, '--strictPort'],
  { cwd: project, stdio: 'inherit' },
);
try {
  const url = `http://localhost:${PORT}/__turbobook`;
  for (let tries = 0; !(await fetch(`${url}/`).catch(() => undefined))?.ok; tries++) {
    if (tries === 30) throw new Error('The dev server did not start.');
    await delay(1000);
  }
  const root = path.join(import.meta.dirname, '..');
  execFileSync('node', [path.join(import.meta.dirname, 'app-check.ts'), url], {
    env: { ...process.env, PROJECT: path.relative(root, project) },
    stdio: 'inherit',
  });
} finally {
  server.kill();
}
