// The order of the sidebar, against story files on disk. Nothing of a story runs.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished, test } from 'vitest';

import type { StorySort } from '../src/shared/contracts.ts';
import { buildIndex, parseStoryFile } from './story-index.ts';

const story = (title: string) =>
  `import preview from './preview';\nconst meta = preview.meta({ title: '${title}' });\nexport const Default = meta.story();\n`;

function project(files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-index-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  return async (patterns: string[]) =>
    (await buildIndex(root, patterns, async () => undefined)).rows.map(([id]) => id);
}

const FILES = {
  'app/Button.stories.tsx': story('Example/Button'),
  'app/Zebra.stories.tsx': story('Animals/Zebra'),
  'kit/ui/Input.stories.tsx': story('Kit/Input'),
  'kit/Shell.stories.tsx': story('Shell/Toolbar'),
  'kit/Brand.stories.tsx': story('Shell/Brand'),
};

test('the sections come in the order of the patterns; the sections of one pattern, and what is in a section, by name', async () => {
  const rows = project(FILES);
  assert.deepEqual(await rows(['kit/**/*.stories.tsx', 'app/**/*.stories.tsx']), [
    'kit',
    'kit-input',
    'kit-input--default',
    'shell',
    'shell-brand',
    'shell-brand--default',
    'shell-toolbar',
    'shell-toolbar--default',
    'animals',
    'animals-zebra',
    'animals-zebra--default',
    'example',
    'example-button',
    'example-button--default',
  ]);
});

test('a file belongs to the first pattern that names it, so a narrower pattern puts its section first', async () => {
  const rows = project(FILES);
  const ids = await rows(['kit/ui/*.stories.tsx', '**/*.stories.tsx']);
  assert.deepEqual(
    ids.filter((id) => !id.includes('-')),
    ['kit', 'animals', 'example', 'shell'],
  );
  assert.equal(ids.filter((id) => id === 'kit-input--default').length, 1);
});

test('a section that two patterns have stories of is one section, at the place of the first', async () => {
  const rows = project({ ...FILES, 'app/Late.stories.tsx': story('Shell/Late') });
  const ids = await rows(['kit/**/*.stories.tsx', 'app/**/*.stories.tsx']);
  assert.deepEqual(
    ids.filter((id) => !id.includes('--') && id.startsWith('shell')),
    ['shell', 'shell-brand', 'shell-late', 'shell-toolbar'],
  );
});

/** One story file, read as the index reads it. A module it imports resolves to the path it names. */
async function read(name: string, code: string) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-index-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(path.join(root, name), code);
  const parsed = await parseStoryFile(path.join(root, name), root, async (source, importer) =>
    path.resolve(path.dirname(importer), source),
  );
  return parsed.stories;
}

test('a story file is read without running it, brackets and TypeScript around its parts too: ids, names, tags, the component and what a story extends', async () => {
  const stories = await read(
    'Button.stories.tsx',
    `import preview from '../.turbobook/preview';
import { Button as Component } from './Button';

const meta = preview.meta({ title: 'Kit/Button', component: (Component), tags: ['autodocs', \`kit\`] } satisfies object);

/** The first one. */
export const Primary = meta.story({ args: { primary: !false, size: -1 } });
export const WithName = (meta.story({ name: 'Named', 'tags': ['a'], play: async () => {} }))!;
export const Extended = (WithName).extend({ tags: ['b'] });
export const NotAStory = other({});
`,
  );
  assert.deepEqual(
    stories.map(({ id, name, tags, line, description }) => ({ id, name, tags, line, description })),
    [
      {
        id: 'kit-button--primary',
        name: 'Primary',
        tags: ['autodocs', 'kit'],
        line: 7,
        description: 'The first one.',
      },
      {
        id: 'kit-button--with-name',
        name: 'Named',
        tags: ['autodocs', 'kit', 'a', 'play-fn'],
        line: 8,
        description: undefined,
      },
      {
        id: 'kit-button--extended',
        name: 'Extended',
        tags: ['autodocs', 'kit', 'a', 'play-fn', 'b'],
        line: 9,
        description: undefined,
      },
    ],
  );
  const { file, ...component } = stories[0].component!;
  assert.deepEqual(
    [path.basename(file), component],
    ['Button', { exportName: 'Button', name: 'Component' }],
  );
  assert.equal(stories[0].importPath, '/Button.stories.tsx');
});

test('a file that does not parse is an error that names the file, not a file without stories', async () => {
  await assert.rejects(
    read('Broken.stories.tsx', 'export const A = meta.story({\n'),
    /^Error: Broken\.stories\.tsx could not be parsed\.\n[^]*Expected `}`/,
  );
});

test("a story's tags start with Storybook's and its preview file's; !dev leaves it out of the sidebar, !autodocs off its generated page", async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-index-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const files: Record<string, string> = {
    '.turbobook/preview.tsx': `export default definePreview({ tags: ['autodocs', 'kit'] });`,
    'src/Button.stories.tsx': `import preview from '../.turbobook/preview';
const meta = preview.meta({ title: 'Kit/Button', tags: ['!kit'] });
export const Shown = meta.story();
export const Hidden = meta.story({ tags: ['!dev'] });
export const NotOnThePage = meta.story({ tags: ['!autodocs', '!test'] });
`,
    'src/Secret.stories.tsx': `import preview from '../.turbobook/preview';
const meta = preview.meta({ title: 'Kit/Secret', tags: ['!dev'] });
export const Only = meta.story();
`,
    // A generated page has the tags of the preview file and the meta, as in Storybook: not those of the story that asked for it.
    'src/Plain.stories.tsx': `const meta = other.meta({ title: 'Kit/Plain' });
export const Asks = meta.story({ tags: ['autodocs', '!dev'] });
`,
  };
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  const index = await buildIndex(root, ['src/*.stories.tsx'], async (source, importer) =>
    path.resolve(path.dirname(importer), `${source}.tsx`),
  );
  const tags = (id: string) => index.entries.get(id)?.tags;
  assert.deepEqual(tags('kit-button--shown'), ['dev', 'test', 'autodocs']);
  assert.deepEqual(tags('kit-button--hidden'), ['test', 'autodocs']);
  assert.deepEqual(tags('kit-button--not-on-the-page'), ['dev']);
  // A story the sidebar leaves out still has its address, and a component whose every page is left out has no row.
  assert.ok(index.entries.has('kit-button--hidden') && index.entries.has('kit-secret--only'));
  assert.deepEqual(
    index.rows.map(([id]) => id),
    [
      'kit',
      'kit-button',
      'kit-button--docs',
      'kit-button--shown',
      'kit-button--not-on-the-page',
      // Its stories are hidden, so its page is all there is of it: one row.
      'kit-plain--docs',
    ],
  );
  assert.deepEqual(index.previews, [path.join(root, '.turbobook/preview.tsx')]);
});

test('a docs file is a story file whose doc comment above its meta is a page', async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-docs-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    'src/Thread.stories.tsx': `import preview from './preview';
const meta = preview.meta({ title: 'Kit/Thread' });
export const ReadOnly = meta.story();
`,
    'src/other.docs.ts': `import preview from './preview';
/** Nothing but words. */
const meta = preview.meta({});
`,
    'src/bare.docs.ts': `import preview from './preview';
const meta = preview.meta({ title: 'Bare' });
`,
    'src/none.docs.ts': `/** # No meta */\nexport default {};\n`,
    'src/fast.docs.tsx': `import preview from './preview';
import * as ThreadStories from './Thread.stories';
import type * as Other from './other.docs';
import { ReadOnly as Reading } from './Thread.stories';

/** Not the page. */
const draft = {};

/**
 * # Fast
 *
 * See {@link Sending} and {@link ThreadStories.ReadOnly | a thread
 * you can read}, or \`{@link Code}\`.
 *
 * @canvas {@link Sending}
 * @controls {@link Reading}
 *
 * | Where | What |
 * | --- | --- |
 * | {@link Other} | {@link ThreadStories the thread} |
 *
 * Mail ada@example.com, or install
 * @turbobook/react.
 *
 * @chart {@link Sending}
 *
 * @canvas Sending
 *
 * - @story {@link Sending}
 *
 * By {@link Nobody}.
 *
 * Words before
 * @story {@link Shown}
 * and *after*, with a break  
 * @controls {@link Shown}
 *
 * > [!NOTE]
 * > Not by {@link Somebody}.
 */
const meta = preview.meta({ title: 'Changes/Fast' });
/** While it goes. */
export const Sending = meta.story();
export const Shown = meta.story({ tags: ['dev'] });
`,
  };
  mkdirSync(path.join(root, 'src'));
  for (const [file, code] of Object.entries(files)) writeFileSync(path.join(root, file), code);
  const { entries, rows } = await buildIndex(
    root,
    ['src/*.{stories,docs}.{ts,tsx}'],
    async (source, importer) => {
      const file = path.resolve(path.dirname(importer), source);
      return [`${file}.tsx`, `${file}.ts`].find(existsSync);
    },
    { modules: { blocks: '', components: {} } },
  );

  const page = entries.get('changes-fast--docs');
  assert.ok(page?.type === 'docs');
  assert.equal(page.of, 'changes-fast');
  const parts = page.parts!;
  assert.deepEqual(
    parts.map((part) =>
      part.type === 'block' ? [part.name, part.props.of, part.line] : part.type,
    ),
    [
      'prose',
      ['Canvas', { $story: 'changes-fast--sending' }, 15],
      ['Controls', { $story: 'kit-thread--read-only' }, 16],
      'prose',
      'problem',
      'problem',
      'prose',
      'problem',
      'prose',
      'problem',
      'prose',
      ['Story', { $story: 'changes-fast--shown' }, 34],
      'prose',
      ['Controls', { $story: 'changes-fast--shown' }, 36],
      'prose',
      'problem',
    ],
  );
  const [intro, table] = parts.filter((part) => part.type === 'prose');
  assert.match(
    intro.html,
    /See <a data-link="0"><\/a> and <a data-link="1">a thread\nyou can read<\/a>/,
  );
  assert.match(intro.html, /<code>\{@link Code\}<\/code>/);
  assert.deepEqual(intro.links, [
    { of: { $story: 'changes-fast--sending' }, name: 'Sending', line: 12 },
    { of: { $story: 'kit-thread--read-only' }, name: 'ThreadStories.ReadOnly', line: 12 },
  ]);
  assert.match(
    table.html,
    /<td><a data-link="0"><\/a><\/td>\n<td><a data-link="1">the thread<\/a>/,
  );
  assert.deepEqual(
    table.links!.map(({ of }) => of),
    [{ $stories: 'other' }, { $stories: 'kit-thread' }],
  );
  // An address and a package are no tags.
  assert.match(table.html, /ada@example\.com[^]*@turbobook\/react\./);
  assert.deepEqual(
    parts.flatMap((part) => (part.type === 'problem' ? [/line \d+/.exec(part.message)![0]] : [])),
    ['line 25', 'line 27', 'line 29', 'line 31', 'line 39'],
  );

  // The page is a row. Its stories are tests with an address, and one has a row when it asks for it.
  assert.deepEqual(entries.get('changes-fast--sending')?.tags, ['test']);
  assert.deepEqual(rows, [
    ['bare--docs', 'Bare', 'd', 0],
    ['changes', 'Changes', 'r', 0],
    ['changes-fast', 'Fast', 'c', 1],
    ['changes-fast--docs', 'Docs', 'd', 2],
    ['changes-fast--shown', 'Shown', 's', 2],
    ['kit', 'Kit', 'r', 0],
    ['kit-thread', 'Thread', 'c', 1],
    ['kit-thread--read-only', 'Read Only', 's', 2],
    ['none--docs', 'none', 'd', 0],
    ['other--docs', 'other', 'd', 0],
  ]);
  const bare = entries.get('bare--docs');
  assert.ok(bare?.type === 'docs' && bare.parts![0].type === 'problem');
  const none = entries.get('none--docs');
  assert.ok(none?.type === 'docs' && none.parts![0].type === 'problem');
});

test('two pages with one id are an error that names both files', async () => {
  const index = (files: Record<string, string>) => project(files)(['src/*.{stories,docs}.tsx']);
  await assert.rejects(
    index({
      'src/A.stories.tsx': story('Kit/A'),
      'src/A.docs.tsx': `/** # A */\n${story('Kit/A')}`,
    }),
    /Two pages have the id "kit-a--default": "Default" of src\/A\.\w+\.tsx and "Default" of src\/A\.\w+\.tsx/,
  );
});

test('the sorters of the project order every page; what is under one branch stays together', async () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-index-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  const rows = async (storySorts: StorySort[]) =>
    (
      await buildIndex(
        root,
        ['kit/**/*.stories.tsx', 'app/**/*.stories.tsx'],
        async () => undefined,
        {
          storySorts,
        },
      )
    ).rows
      .map(([id]) => id)
      .filter((id) => !id.includes('-'));
  // Without sorters: the order of the patterns, then by name.
  assert.deepEqual(await rows([]), ['kit', 'shell', 'animals', 'example']);
  assert.deepEqual(await rows([{ order: ['Example', 'Shell'] }]), [
    'example',
    'shell',
    'kit',
    'animals',
  ]);
  assert.deepEqual(await rows([{ order: ['Example', '*', 'Kit'] }]), [
    'example',
    'shell',
    'animals',
    'kit',
  ]);
  // A comparator, as Storybook hands one: what is under a branch stays together.
  const ids = (
    await buildIndex(
      root,
      ['kit/**/*.stories.tsx', 'app/**/*.stories.tsx'],
      async () => undefined,
      {
        storySorts: [(x, y) => y.title.localeCompare(x.title)],
      },
    )
  ).rows.map(([id]) => id);
  assert.deepEqual(
    ids.filter((id) => id.startsWith('shell')),
    ['shell', 'shell-toolbar', 'shell-toolbar--default', 'shell-brand', 'shell-brand--default'],
  );
});

test("a story's own globals are read from the text, over its meta's; what is not a literal is a problem with its line", async () => {
  const [plain, own, unread] = await read(
    'Theme.stories.tsx',
    `import preview from '../.turbobook/preview';
const meta = preview.meta({ title: 'Kit/Theme', globals: { theme: 'dark', backgrounds: { value: 'dark' } } });
export const Plain = meta.story();
export const Own = meta.story({ globals: { theme: 'light' } });
export const Unread = meta.story({ globals: { theme: chosen } });
`,
  );
  assert.deepEqual(plain.globals, { theme: 'dark', backgrounds: { value: 'dark' } });
  assert.deepEqual(own.globals, { theme: 'light', backgrounds: { value: 'dark' } });
  // What the server cannot read is not known: the meta's value for it is not the story's, and locks nothing.
  assert.deepEqual(unread.globals, { backgrounds: { value: 'dark' } });
  assert.deepEqual(
    unread.problems?.map(({ line, message }) => [line, message]),
    [[5, 'this is not a literal']],
  );
});
