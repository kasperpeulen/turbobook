// The order of the sidebar, against story files on disk. Nothing of a story runs.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished, test } from 'vitest';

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
  return parseStoryFile(path.join(root, name), root, async (source, importer) =>
    path.resolve(path.dirname(importer), source),
  );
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

test("a story written as its render alone is a story like any other: its name is its export's, its tags its meta's, its code what is written", async () => {
  const stories = await read(
    'Toggle.stories.tsx',
    `import preview from '../.turbobook/preview';
import { Toggle } from './Toggle';

const meta = preview.meta({ title: 'Kit/Toggle', component: Toggle, tags: ['autodocs'], play: async () => {} });

/** Pressed from the start. */
export const Pressed = meta.story(() => <Toggle defaultPressed>Bold</Toggle>);
export const WithABody = meta.story(function () {
  return <Toggle>Bold</Toggle>;
});
export const Extended = Pressed.extend({ name: 'More', tags: ['b'] });
`,
  );
  assert.deepEqual(
    stories.map(({ id, name, tags, line, description, code }) => ({
      id,
      name,
      tags,
      line,
      description,
      code,
    })),
    [
      {
        id: 'kit-toggle--pressed',
        name: 'Pressed',
        tags: ['autodocs', 'play-fn'],
        line: 7,
        description: 'Pressed from the start.',
        code: 'export const Pressed = meta.story(() => <Toggle defaultPressed>Bold</Toggle>);',
      },
      {
        id: 'kit-toggle--with-a-body',
        name: 'With A Body',
        tags: ['autodocs', 'play-fn'],
        line: 8,
        description: undefined,
        code: 'export const WithABody = meta.story(function () {\n  return <Toggle>Bold</Toggle>;\n});',
      },
      {
        id: 'kit-toggle--extended',
        name: 'More',
        tags: ['autodocs', 'play-fn', 'b'],
        line: 11,
        description: undefined,
        code: "export const Extended = Pressed.extend({ name: 'More', tags: ['b'] });",
      },
    ],
  );
  assert.equal(stories[0].component?.name, 'Toggle');
  assert.equal(stories[0].problems, undefined);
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
      'kit-plain',
      'kit-plain--docs',
    ],
  );
  assert.deepEqual(index.previews, [path.join(root, '.turbobook/preview.tsx')]);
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

test("a meta's subcomponents are read as a pattern: Many, OneOf and Optional of the renderer, a fragment as a group, and a tag as it is written", async () => {
  // The renderer is what the preview file imports `definePreview` from, whatever that is called.
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-subcomponents-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    path.join(root, 'preview.ts'),
    `import { definePreview } from './lib/../renderer.ts';\nexport default definePreview();\n`,
  );
  const read = (name: string, code: string) => {
    writeFileSync(path.join(root, name), code);
    return parseStoryFile(path.join(root, name), root, async (source, importer) =>
      path.resolve(path.dirname(importer), source),
    );
  };
  const [story] = await read(
    'Menu.stories.tsx',
    `import preview from './preview.ts';
import { Many, OneOf as Either } from './renderer.ts';
import * as renderer from './renderer.ts';
import { Menu, Item, Label, Separator, Many as Mine } from './Menu';

const meta = preview.meta({
  component: Menu,
  subcomponents: (
    <Menu>
      <renderer.Optional>
        <Label>Label</Label>
      </renderer.Optional>
      <Many>
        <Either>
          <Item
            value="item"
            disabled
          >
            An item
          </Item>
          <>
            <Separator />
            <Menu.Sub />
          </>
        </Either>
      </Many>
      {note}
      <Mine />
    </Menu>
  ),
});
export const Default = meta.story();
`,
  );
  const element = (name: string, more: object = {}) => ({
    is: 'element',
    name,
    attributes: '',
    parts: [],
    ...more,
  });
  assert.deepEqual(
    story.subcomponents,
    element('Menu', {
      parts: [
        { is: 'optional', parts: [element('Label', { text: 'Label' })] },
        {
          is: 'many',
          parts: [
            {
              is: 'oneOf',
              parts: [
                element('Item', { attributes: ' value="item" disabled', text: 'An item' }),
                { is: 'group', parts: [element('Separator'), element('Menu.Sub')] },
              ],
            },
          ],
        },
        // A component of the project's own that is called as one of the three is a component.
        element('Mine'),
      ],
    }),
  );
});

test('a meta without subcomponents, or with something else than a tree of JSX there, has none', async () => {
  const meta = (more: string) =>
    `import preview from '../.turbobook/preview';\nconst meta = preview.meta({ ${more} });\nexport const Default = meta.story();\n`;
  assert.equal((await read('A.stories.tsx', meta('')))[0].subcomponents, undefined);
  assert.equal(
    (await read('B.stories.tsx', meta('subcomponents: { Item }')))[0].subcomponents,
    undefined,
  );
});
