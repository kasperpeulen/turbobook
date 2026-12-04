// Brings a branch up to `main` across a commit that formats the repository, without a conflict
// of form. Run from a clean working tree; a branch runs main's copy, which knows main's commits:
//
//   git fetch origin && git show origin/main:tools/follow-format.ts > /tmp/follow-format.ts && pnpm node /tmp/follow-format.ts
//
// A format commit on `main` is one whose title starts with "Format the repository with Oxfmt",
// and it is exactly what `pnpm fix` wrote on the commit before it. So to follow one is three steps:
// merge what `main` was just before it, run `pnpm fix` on the branch, and merge the format commit
// itself keeping this branch's side, which is that same formatter run on more files. Then the
// rest of `main`, where a conflict is a real one, and an install. A conflict this program stops
// on is a real one too: resolve it, commit, and run it again.
import { execFileSync } from 'node:child_process';

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 }).trimEnd();
const succeeds = (...args: string[]) => {
  try {
    execFileSync('git', args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const pnpm = (...args: string[]) => execFileSync('pnpm', args, { stdio: 'inherit' });

/** Merges `ref`. The lockfile is pnpm's to merge: two sides that both changed it leave markers, which an install puts right. */
function merge(ref: string, what: string) {
  const merged = succeeds('merge', '--no-edit', ref);
  if (!merged && git('diff', '--name-only', '--diff-filter=U') !== 'pnpm-lock.yaml') {
    throw new Error(`${what} conflicts with this branch. Resolve it, commit, and run this again.`);
  }
  pnpm('install', '--fix-lockfile');
  git('add', 'pnpm-lock.yaml');
  if (!merged) git('commit', '--quiet', '--no-edit');
  else if (!succeeds('diff', '--cached', '--quiet'))
    git('commit', '--quiet', '--message', `The lockfile, after merging ${what.toLowerCase()}`);
}

function follow(main = 'origin/main') {
  if (git('status', '--porcelain'))
    throw new Error('Commit or put away your changes first: following merges into this branch.');
  if (main === 'origin/main') git('fetch', '--quiet', 'origin', 'main');
  const formats = git('log', '--reverse', '--format=%H %s', `HEAD..${main}`)
    .split('\n')
    .map((line) => line.split(' '))
    .filter(([, ...title]) => title.join(' ').startsWith('Format the repository with Oxfmt'))
    .map(([commit]) => commit);
  for (const format of formats) {
    const before = git('rev-parse', `${format}^`);
    if (!succeeds('merge-base', '--is-ancestor', before, 'HEAD'))
      merge(before, `What main was before ${format.slice(0, 7)}`);
    const changed = new Set(git('diff', '--name-only', before, 'HEAD').split('\n'));
    pnpm('fix');
    git('add', '--all');
    if (!succeeds('diff', '--cached', '--quiet'))
      git('commit', '--quiet', '--message', 'Format with Oxfmt, as main did');
    // A file this branch did not change is now what the format commit made of it, or that commit
    // holds more than `pnpm fix` wrote, and keeping this branch's side would undo that on `main`.
    const more = git('diff', '--name-only', format, 'HEAD')
      .split('\n')
      .filter((file) => file && !changed.has(file));
    if (more.length) {
      throw new Error(
        `${format.slice(0, 7)} on main holds more than pnpm fix writes, in ${more.join(', ')}. Ask its author: a format commit is the formatter's output and nothing else.`,
      );
    }
    git(
      'merge',
      '--quiet',
      '--strategy=ours',
      '--message',
      `Follow main's format ${format.slice(0, 7)}\n\nThis branch's side is pnpm fix on it, which is what that commit is on main.`,
      format,
    );
  }
  merge(main, 'What main changed since');
  console.log(
    formats.length
      ? `This branch follows ${formats.length} format commit(s) of main, has all of main, and is installed.`
      : 'This branch has all of main, and is installed.',
  );
}

try {
  process.chdir(git('rev-parse', '--show-toplevel'));
  follow(process.argv[2]);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
