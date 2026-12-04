// Revisions against a real Vite server over a small project, wired as the plugin wires them: Vite
// hears of a file, tells its module graph, and calls `hotUpdate`. No browser, and no code of the
// project runs. The server watches nothing: a test says when Vite hears of a file, as Vite's watcher
// would. With the real watcher a test raced it (a file written before the watcher had read the
// folder is never heard of, and a second word about one save passed for the next save).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { createServer, type Plugin } from 'vite';
import { onTestFinished, test } from 'vitest';

import { createRevisions, type Revisions } from './revisions.ts';

const FILES: Record<string, string> = {
  'src/a.stories.ts': `import { a } from './a';\nimport './global.css';\nexport const A = a;\n`,
  'src/a.ts': `import { shared } from './shared';\nexport const a = shared + 1;\n`,
  'src/b.stories.ts': `import { b } from './b';\nexport const B = b;\n`,
  'src/b.ts': `export const b = 2;\n`,
  'src/c.stories.ts': `import { shared } from './shared';\nimport source from './shared.ts?raw';\nexport const C = [shared, source];\n`,
  'src/shared.ts': `export const shared = 1;\n`,
  'src/global.css': `@import './tokens.css';\n.button { color: var(--color); }\n`,
  'src/tokens.css': `:root { --color: red; }\n`,
  'src/notes.md': `Nothing here ends up in a page.\n`,
};
const A = '/src/a.stories.ts';
const B = '/src/b.stories.ts';
const C = '/src/c.stories.ts';

/** A project of its own per test, and a server that is closed with it. */
async function start(
  root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-revisions-'))),
) {
  const write = (file: string, content: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  };
  for (const [file, content] of Object.entries(FILES)) write(file, content);

  let revisions: Revisions;
  let noticed = (_file: string) => {};
  const plugins: Plugin[] = [
    {
      // A CSS tool that reads the whole project to make a stylesheet, as Tailwind does: it watches a file its output does not depend on.
      name: 'reads-everything',
      transform(_code, id) {
        if (id.endsWith('global.css')) this.addWatchFile(path.join(root, 'src/notes.md'));
      },
    },
    {
      name: 'as-the-plugin-does',
      hotUpdate({ type, file }) {
        if (this.environment.name !== 'client') return;
        revisions.reached({ type, file });
        noticed(file);
      },
    },
  ];
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: null },
    appType: 'custom',
  });
  onTestFinished(() => server.close());
  revisions = createRevisions(server.environments.client, 'seed');

  /** Vite hears of a file, as its watcher would tell it. Resolves when it has told its module graph. */
  const hears = async (event: 'add' | 'change' | 'unlink', file: string) => {
    const told = new Promise<void>(
      (resolve) => (noticed = (heard) => heard === path.join(root, file) && resolve()),
    );
    server.watcher.emit(event, path.join(root, file));
    await told;
  };
  /** Writes a file (or removes it), lets Vite hear of it, and settles: the roots whose revision is another one now. */
  const change = async (file: string, content?: string) => {
    const event =
      content === undefined ? 'unlink' : existsSync(path.join(root, file)) ? 'change' : 'add';
    if (content === undefined) rmSync(path.join(root, file));
    else write(file, content);
    await hears(event, file);
    return revisions.settle();
  };
  return { root, revisions, change, write, hears };
}

test('a revision is the same after a restart', async () => {
  const first = await start();
  const second = await start(first.root);
  assert.equal(await first.revisions.of(A), await second.revisions.of(A));
  assert.notEqual(await first.revisions.of(A), await first.revisions.of(B));
});

test('a change reaches the roots that load the file, and no other', async () => {
  const { revisions, change } = await start();
  const [a, b] = [await revisions.of(A), await revisions.of(B)];
  assert.deepEqual(await change('src/shared.ts', `export const shared = 5;\n`), [A]);
  assert.notEqual(await revisions.of(A), a);
  assert.equal(await revisions.of(B), b);
  // Putting the old text back brings the old revision back.
  assert.deepEqual(await change('src/shared.ts', FILES['src/shared.ts']), [A]);
  assert.equal(await revisions.of(A), a);
});

test('a save that changes nothing changes no revision', async () => {
  const { revisions, change } = await start();
  await Promise.all([revisions.of(A), revisions.of(B)]);
  assert.deepEqual(await change('src/shared.ts', FILES['src/shared.ts']), []);
});

test('a file that is saved but that Vite has not noticed yet is not in the revision', async () => {
  const { revisions, write, hears } = await start();
  const before = await revisions.of(A);
  // On disk, and no word from the watcher yet: Vite still serves what it compiled before, and a run would see that.
  write('src/shared.ts', `export const shared = 9;\n`);
  assert.equal(await revisions.of(A), before);
  // Vite hears of it. From here on it serves the new code, and the revision is another one.
  await hears('change', 'src/shared.ts');
  assert.notEqual(await revisions.of(A), before);
});

test('a file that is imported in two ways counts', async () => {
  const { revisions, change } = await start();
  await Promise.all([revisions.of(A), revisions.of(B), revisions.of(C)]);
  assert.deepEqual((await change('src/shared.ts', `export const shared = 11;\n`)).sort(), [A, C]);
});

test('a stylesheet counts by what it compiles to', async () => {
  const { revisions, change } = await start();
  await Promise.all([revisions.of(A), revisions.of(B)]);
  // A file the CSS tool reads, with no effect on the sheet: nothing changed for any story.
  assert.deepEqual(await change('src/notes.md', `Still nothing.\n`), []);
  // A file the sheet is made of.
  assert.deepEqual(await change('src/tokens.css', `:root { --color: blue; }\n`), [A]);
});

test('a new import is followed', async () => {
  const { revisions, change } = await start();
  await Promise.all([revisions.of(A), revisions.of(B)]);
  assert.deepEqual(
    await change('src/b.ts', `import { shared } from './shared';\nexport const b = shared;\n`),
    [B],
  );
  assert.deepEqual((await change('src/shared.ts', `export const shared = 7;\n`)).sort(), [A, B]);
});

test('a file that appears changes the roots whose imports now resolve to it', async () => {
  const { revisions, change } = await start();
  await change('src/b.ts', `import { extra } from './extra';\nexport const b = extra;\n`);
  const [a, broken] = [await revisions.of(A), await revisions.of(B)];
  assert.deepEqual(await change('src/extra.ts', `export const extra = 3;\n`), [B]);
  assert.notEqual(await revisions.of(B), broken);
  assert.equal(await revisions.of(A), a);
  assert.deepEqual(await change('src/extra.ts'), [B]);
});

test('a file that does not compile has a revision, and another one once it is fixed', async () => {
  const { revisions, change } = await start();
  const fine = await revisions.of(B);
  assert.deepEqual(await change('src/b.ts', `export const b = ;\n`), [B]);
  assert.notEqual(await revisions.of(B), fine);
  assert.deepEqual(await change('src/b.ts', FILES['src/b.ts']), [B]);
  assert.equal(await revisions.of(B), fine);
});
