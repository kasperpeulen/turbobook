// The rename of the project to Turbobook, as a program: every name that was `sb`, "Storybook from
// scratch" or Storybook's own name used as ours becomes `turbobook`, and a command in a document
// runs a tool on the repository's Node. One commit on `main` is exactly what this writes ("the
// rename"); the commit after it adds this file and what a program cannot do.
//
//   node tools/rename.ts            rewrites the working tree
//   node tools/rename.ts --follow   brings a branch that started before the rename up to `main`
//
// A branch does not have this file yet, so it runs main's copy:
//
//   git fetch origin && git show origin/main:tools/rename.ts > /tmp/rename.ts && node /tmp/rename.ts --follow
//
// To follow is three merges. First what `main` was just before the rename. Then the rename itself:
// its outcome on a branch is this program run on the branch, so that is what the merge commit holds,
// and a line this program changed on both sides does not conflict. Last the rest of `main`, where
// a conflict is a real one, and an install, which also puts the lockfile right. A name this program
// does not know stays as the branch wrote it: that is the branch's to rename by hand, as `main` did.
//
// Delete this file when no branch from before the rename is left.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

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

/** A name of ours is `turbobook` and never shorter. What names the real Storybook stays: its packages, its site, `real/`. */
const NAME = /(?<![A-Za-z0-9])sb(?![a-z0-9])(?!-\d)(?!-show-)/g;

const RULES: [RegExp, string][] = [
  // Where it is served, where it lives in a project, what it writes.
  [/\/__storybook\b/g, '/__turbobook'],
  [/(?<!real\/)\.storybook(?![\w-])/g, '.turbobook'],
  [/(?<!real\/)storybook-static\b/g, 'turbobook-static'],
  [/\.cache\/storybook\b/g, '.cache/turbobook'],
  [/http:\/\/storybook(?=\.localhost|[/$'"`])/g, 'http://turbobook'],
  [/\bstorybook-(root|error|explorer-tree)\b/g, 'turbobook-$1'],
  // How it is started and built.
  [/\bbuild-storybook\b/g, 'build-turbobook'],
  [/(--mode[ =]|--mode', '|mode === ')storybook\b/g, '$1turbobook'],
  // What it is called in code.
  [/"name": "storybook-from-scratch"/g, '"name": "turbobook-monorepo"'],
  [/storybook-from-scratch/g, 'turbobook'],
  [/Storybook from scratch/g, 'Turbobook'],
  [
    /Prototype core of a Storybook designed from scratch/g,
    'The core of Turbobook, a prototype of Storybook rebuilt from scratch',
  ],
  [/\bstorybook\(/g, 'turbobook('],
  [/\{ storybook \}/g, '{ turbobook }'],
  [/#storybook(?=['"`])/g, '#turbobook'],
  [/\bStorybook(?=[A-Z][a-z])|(?<=[a-z])Storybook\b/g, 'Turbobook'],
  // What a person reads: the title of a page, the start of a line in the terminal.
  [/⋅ Storybook\b/g, '⋅ Turbobook'],
  [/(?<=[`'"](?:\\n|\s)*)Storybook: /g, 'Turbobook: '],
  // Three sentences of the README that say Storybook and mean this. Other branches rewrite the text around them.
  [/Storybook is a Vite plugin/g, 'Turbobook is a Vite plugin'],
  [/is Storybook's own data/g, "is Turbobook's own data"],
  [/are Storybook's own, as before/g, "are Turbobook's own, as before"],
  [/\bSb\b/g, 'Turbobook'],
  [NAME, 'turbobook'],
];

const TEXT = /\.(?:[cm]?[jt]sx?|json|css|html|mdx?|sh|ya?ml)$|(?:^|\/)\.gitignore$/;
/** What was measured and what was photographed is a record: it keeps the names of its day. */
const RECORDS = /^(?:tools\/results|shots)\//;

const renamedPath = (file: string) =>
  file
    .split('/')
    .map((segment) =>
      segment === 'sb'
        ? 'turbobook'
        : segment === '.storybook' && !file.startsWith('real/')
          ? '.turbobook'
          : segment,
    )
    .join('/');

const renamedText = (file: string, text: string) => {
  // A lockfile is names and hashes. Only its names are ours.
  if (path.basename(file) === 'pnpm-lock.yaml')
    return text.replace(/^(?!.*(?:integrity|resolution)).*$/gm, (line) =>
      line.replace(NAME, 'turbobook'),
    );
  const renamed = RULES.reduce((next, [from, to]) => next.replace(from, to), text);
  // A document's command runs a tool through pnpm, so on the Node the repository declares.
  return /\.mdx?$/.test(file)
    ? renamed.replace(/(?<!pnpm )\bnode tools\//g, 'pnpm node tools/')
    : renamed;
};

function rename() {
  // A build under its old name is ignored now and would be a folder of new files under the new name's ignore rule.
  const builds = git('ls-files', '--others', '--ignored', '--exclude-standard', '--directory')
    .split('\n')
    .filter((folder) => /(?:^|\/)storybook-static\/$/.test(folder) && !folder.startsWith('real/'));
  const files = git('ls-files')
    .split('\n')
    .filter((file) => !RECORDS.test(file) && existsSync(file));
  const left = new Set<string>();
  for (const file of files) {
    const to = renamedPath(file);
    if (to !== file) {
      mkdirSync(path.dirname(to), { recursive: true });
      git('mv', file, to);
      const segments = file.split('/');
      left.add(
        segments
          .slice(0, segments.findIndex((segment, i) => segment !== to.split('/')[i]) + 1)
          .join('/'),
      );
    }
    if (!TEXT.test(to) && path.basename(to) !== 'pnpm-lock.yaml') continue;
    const text = readFileSync(to, 'utf8');
    const next = renamedText(to, text);
    if (next !== text) writeFileSync(to, next);
  }
  // A folder that was renamed leaves what git does not track behind (`node_modules`, a build): it goes, unless somebody's file is in it.
  for (const folder of left)
    if (existsSync(folder) && !git('ls-files', '--others', '--exclude-standard', '--', folder))
      rmSync(folder, { recursive: true });
  for (const folder of builds) rmSync(folder, { recursive: true, force: true });
}

/** `main` is another ref only to try this out before `main` has the rename. */
function follow(main = 'origin/main') {
  if (git('status', '--porcelain'))
    throw new Error('Commit or put away your changes first: following merges into this branch.');
  git('fetch', 'origin', 'main');
  const added = git('log', '--diff-filter=A', '--format=%H', main, '--', 'tools/rename.ts')
    .split('\n')
    .at(-1);
  if (!added) throw new Error(`${main} has no tools/rename.ts: there is nothing to follow.`);
  const renamed = git('rev-parse', `${added}^`);
  const has = (commit: string, file: string) => succeeds('cat-file', '-e', `${commit}:${file}`);
  if (
    !has(renamed, 'packages/turbobook/package.json') ||
    !has(`${renamed}^`, 'packages/sb/package.json')
  )
    throw new Error(
      `The rename is not a commit of its own on ${main}, so there is nothing to merge with. Was it squashed?`,
    );
  const conflicts = (what: string) =>
    new Error(`${what} conflicts with this branch. Resolve it, commit, and run this again.`);
  if (!succeeds('merge-base', '--is-ancestor', renamed, 'HEAD')) {
    if (!succeeds('merge', '--no-edit', `${renamed}^`))
      throw conflicts('What main was before the rename');
    git('merge', '--strategy=ours', '--no-commit', renamed);
    rename();
    git('add', '--update');
    git(
      'commit',
      '--quiet',
      '--message',
      "Follow main's rename to Turbobook\n\nThe outcome of tools/rename.ts on this branch, as the merge of main's own rename.",
    );
  }
  // The lockfile is pnpm's to merge: two sides that both changed it leave markers, or lines that no longer agree.
  const merged = succeeds('merge', '--no-edit', main);
  if (!merged && git('diff', '--name-only', '--diff-filter=U') !== 'pnpm-lock.yaml')
    throw conflicts('What main changed after the rename');
  execFileSync('pnpm', ['install', '--fix-lockfile'], { stdio: 'inherit' });
  git('add', 'pnpm-lock.yaml');
  if (!merged) git('commit', '--quiet', '--no-edit');
  else if (!succeeds('diff', '--cached', '--quiet'))
    git('commit', '--quiet', '--message', 'The lockfile, after following main');
  console.log('This branch has all of main, under the new names, and is installed.');
}

try {
  process.chdir(git('rev-parse', '--show-toplevel'));
  const at = process.argv.indexOf('--follow');
  if (at < 0) rename();
  else follow(process.argv[at + 1]);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
