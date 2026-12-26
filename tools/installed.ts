// A project that installed the packages: the example app on TanStack Start, copied out of the
// repository, with the packages as they are published. Its stories run, and its static build is made.
// Usage: pnpm node tools/installed.ts turbobook@<url> @turbobook/react@<url> …
//        (a URL of pkg.pr.new, or `file:` and the path of a tarball)
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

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
