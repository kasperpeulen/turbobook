// TypeScript only (AGENTS.md). Fails when the repository holds a JavaScript file: one that is
// tracked, or a new one that the next commit would add. What `.gitignore` names does not count,
// so a build may write JavaScript. `pnpm typecheck` runs this first: a JavaScript file is a file
// the type check does not see.
import { execFileSync } from 'node:child_process';

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n');
const javascript = files.filter((file) => /\.[cm]?jsx?$/.test(file));
if (javascript.length > 0) {
  console.error(`TypeScript only: ${javascript.join(', ')}\nRename it to .ts (or .tsx) and type it. Node runs a .ts file as it is: pnpm node tools/<script>.ts`);
  process.exit(1);
}
