// The server's half of the blocks: what the endpoint makes of a page's parts, over a stand-in for
// Turbobook's own data.
import assert from 'node:assert/strict';

import {
  createApi,
  type BlockProp,
  type DocsEntry,
  type DocsPart,
  type ServerApi,
  type StoryEntry,
} from 'turbobook/server';
import { test } from 'vitest';

import docs, { type ArticlePart, type TocEntry } from './api.ts';

const story = (exportName: string, more: Partial<StoryEntry> = {}): StoryEntry => ({
  type: 'story',
  id: `example-button--${exportName.toLowerCase()}`,
  title: 'Example/Button',
  name: exportName,
  exportName,
  importPath: '/src/Button.stories.tsx',
  componentId: 'example-button',
  tags: ['dev', 'test', 'autodocs'],
  line: 1,
  code: `export const ${exportName} = meta.story();`,
  component: { file: '/project/src/Button.tsx', exportName: 'Button', name: 'Button' },
  ...more,
});
const stories = [
  story('Primary', { argsOnly: true, subtitle: 'Something to click' }),
  story('Large', { description: 'For a **big** moment.' }),
];
const inline = story('Inline1', {
  id: 'example-button--docs-inline-1',
  name: 'Docs inline 1',
  importPath: '/src/Button.mdx',
  tags: ['inline'],
  code: undefined,
  component: undefined,
});
const block = (name: string, props: Record<string, unknown> = {}, line = 1) =>
  ({ type: 'block', name, props, line }) as DocsPart;
/** A story's code, as the stand-in below colours it. */
const code = (text: string) => ({ text, html: `<pre>${text}</pre>` });
const FILES: Record<string, string> = { '/project/src/README.md': '# Read me' };

/** The parts the endpoint answers with, for a page with these parts of its own (none: a generated page). */
async function answer(
  parts?: DocsPart[],
  page: Partial<DocsEntry> = {},
  more: StoryEntry[] = [],
): Promise<{ parts: ArticlePart[]; toc: TocEntry[] }> {
  const entry: DocsEntry = {
    type: 'docs',
    id: 'example-button--docs',
    title: 'Example/Button',
    name: 'Docs',
    importPath: '/src/Button.mdx',
    tags: [],
    of: 'example-button',
    parts,
    ...page,
  };
  const asked: string[] = [];
  const turbobook = {
    base: '/book',
    index: async () => ({
      entries: new Map([entry, ...stories, ...more, inline].map((item) => [item.id, item])),
      rows: [],
    }),
    docs: async (id: string) => (id === entry.id ? entry : undefined),
    story: async (id: string) => {
      asked.push(id);
      const found = [...stories, ...more, inline].find((item) => item.id === id);
      return (
        found && {
          ...found,
          reports: { 'core/height': { value: { height: id.includes('inline') ? 120 : 68 } } },
          prepared: { args: { label: 'Button' }, argTypes: {}, parameters: {} },
        }
      );
    },
    component: async () => ({
      description: 'A `button`.',
      props: [{ name: 'label', type: 'string', kind: ['string'], required: true }],
    }),
    markdown: async (text: string) => `<p>${text}</p>`,
    highlight: async (text: string) => `<pre>${text}</pre>`,
    text: async (file: string) => FILES[file] ?? Promise.reject(new Error('no such file')),
  } as unknown as ServerApi;
  const app = createApi()
    .use(async (c, next) => (c.set('turbobook', turbobook), next()))
    .route('/', docs);
  const response = await app.request('/docs/example-button--docs');
  assert.equal(response.status, 200);
  return (await response.json()) as { parts: ArticlePart[]; toc: TocEntry[] };
}
const article = async (parts?: DocsPart[], page: Partial<DocsEntry> = {}, more?: StoryEntry[]) =>
  (await answer(parts, page, more)).parts;

test('a link in prose leads to a story or a page, under its name when it has no words of its own', async () => {
  const link = (of: BlockProp) => ({ of, name: 'Name', line: 3 });
  const parts = await article(
    [
      {
        type: 'prose',
        html: '<p><a data-link="0"></a>, <a data-link="1">this page</a>, <a data-link="2"></a>, <a data-link="3"></a></p>',
        links: [
          link({ $story: 'example-button--primary' }),
          link({ $stories: 'example-button' }),
          link({ $stories: 'plain' }),
          link({ $import: { file: '/project/src/Button.tsx', name: 'Button' } }),
        ],
      },
    ],
    {},
    [story('Plain', { id: 'plain--one', name: 'A & B', componentId: 'plain' })],
  );
  assert.deepEqual(parts[0], {
    type: 'prose',
    html: '<p><a href="/book/story/example-button--primary">Primary</a>, <a href="/book/docs/example-button--docs">this page</a>, <a href="/book/story/plain--one">A &amp; B</a>, <code>Name</code></p>',
  });
  assert.match(
    parts[1].type === 'problem' ? parts[1].message : '',
    /Name\} on line 3 leads nowhere/,
  );
  assert.equal(parts.length, 2);
});

test('a generated page is the same blocks: title, subtitle, description, the first story, its controls, the other stories', async () => {
  const { parts, toc } = await answer();
  assert.deepEqual(
    parts.map((part) => part.type),
    ['heading', 'subtitle', 'prose', 'canvas', 'controls', 'heading', 'heading', 'prose', 'canvas'],
  );
  assert.deepEqual(parts[0], { type: 'heading', level: 1, text: 'Button' });
  assert.deepEqual(parts[1], { type: 'subtitle', text: 'Something to click' });
  assert.deepEqual(parts[2], { type: 'prose', html: '<p>A `button`.</p>' });
  // The first story has no name above it, its height is what the run through Vitest measured, and it has its toolbar.
  // It is its component and its args, so its code can be written from them.
  assert.deepEqual(parts[3], {
    type: 'canvas',
    story: { id: 'example-button--primary', name: '', height: 68 },
    code: {
      text: 'export const Primary = meta.story();',
      jsx: { component: 'Button', args: { label: 'Button' } },
    },
    toolbar: true,
  });
  assert.equal(parts[4].type === 'controls' && parts[4].storyId, 'example-button--primary');
  assert.deepEqual(parts[5], { type: 'heading', level: 2, text: 'Stories', id: 'stories' });
  // A story's name is a heading that a link can point at, Storybook's anchor, and its doc comment is Markdown.
  assert.deepEqual(parts[6], {
    type: 'heading',
    level: 3,
    text: 'Large',
    id: 'anchor--example-button--large',
  });
  assert.deepEqual(parts[7], { type: 'prose', html: '<p>For a **big** moment.</p>' });
  // The table of contents is the page's headings below its title.
  assert.deepEqual(toc, [
    { id: 'stories', text: 'Stories', level: 2 },
    { id: 'anchor--example-button--large', text: 'Large', level: 3 },
  ]);
});

test('a story tagged !autodocs is not listed, as in Storybook: on a generated page, and by `Stories` on a written one', async () => {
  const hidden = story('Hidden', { tags: ['dev', 'test'] });
  const shows = (parts: ArticlePart[]) =>
    parts.some((part) => part.type === 'canvas' && part.story.id === hidden.id);
  assert.equal(shows(await article(undefined, {}, [hidden])), false);
  assert.equal(shows(await article([block('Stories')], {}, [hidden])), false);
});

test('a docs component of the manager gets what is inside it made as the page is, and its headings are in the table of contents', async () => {
  const { parts, toc } = await answer([
    // As the split writes it: an anchor in the heading, and `&` as a reference by number.
    {
      type: 'prose',
      html: '<h2 id="usage"><a class="turbobook-anchor" aria-hidden="true" tabindex="-1" href="#usage"></a>Usage &#x26; <code>rules</code></h2>',
    },
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Callout',
      props: { tone: 'tip' },
      line: 9,
      children: [
        { type: 'prose', html: '<h3 id="inside">Inside</h3>' },
        block('Canvas', { of: { $story: 'example-button--large' } }),
      ],
    },
  ]);
  assert.deepEqual(parts[1], {
    type: 'component',
    module: '.turbobook/manager.tsx',
    name: 'Callout',
    props: { tone: 'tip' },
    line: 9,
    children: [
      { type: 'prose', html: '<h3 id="inside">Inside</h3>' },
      {
        type: 'canvas',
        story: { id: 'example-button--large', name: 'Large', height: 68 },
        code: code('export const Large = meta.story();'),
      },
    ],
  });
  assert.deepEqual(toc, [
    { id: 'usage', text: 'Usage & rules', level: 2 },
    { id: 'inside', text: 'Inside', level: 3 },
  ]);
});

test('a heading’s id is the page’s once: the Markdown of a block and a block’s heading get one of their own', async () => {
  const usage = (level: number) =>
    `<h${level} id="usage"><a class="turbobook-anchor" aria-hidden="true" tabindex="-1" href="#usage"></a>Usage</h${level}>`;
  const { parts, toc } = await answer([
    {
      type: 'prose',
      html: `${usage(2)}<h2 id="stories"><a class="turbobook-anchor" aria-hidden="true" tabindex="-1" href="#stories"></a>Stories</h2>`,
    },
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Callout',
      props: {},
      line: 3,
      children: [{ type: 'prose', html: usage(3) }],
    },
    block('Stories', { includePrimary: false }),
  ]);
  assert.deepEqual(
    toc.map((entry) => entry.id),
    ['usage', 'stories', 'usage-1', 'stories-1', 'anchor--example-button--large'],
  );
  // The anchor goes with its heading.
  assert.match(
    parts[1].type === 'component' && parts[1].children[0].type === 'prose'
      ? parts[1].children[0].html
      : '',
    /<h3 id="usage-1"><a class="turbobook-anchor"[^>]* href="#usage-1">/,
  );
});

test('Subtitle and Markdown: what they hold, the meta, and a file the page imports', async () => {
  assert.deepEqual(
    await article([
      block('Subtitle', { children: 'Mine' }),
      block('Subtitle'),
      block('Markdown', { children: '\n    # Hi\n      indented\n' }),
      block('Markdown', {
        children: { $import: { file: '/project/src/README.md', name: 'default' } },
      }),
    ]),
    [
      { type: 'subtitle', text: 'Mine' },
      { type: 'subtitle', text: 'Something to click' },
      { type: 'prose', html: '<p># Hi\n  indented</p>' },
      { type: 'prose', html: '<p># Read me</p>' },
    ],
  );
  const messages = (
    await article([
      block('Markdown'),
      block('Markdown', {
        children: { $import: { file: '/project/src/Gone.md', name: 'default' } },
      }),
      block('Markdown', { children: { $import: { file: '/project/src/copy.ts', name: 'intro' } } }),
    ])
  ).map((part) => part.type === 'problem' && part.message);
  assert.deepEqual(messages, [
    'Line 1: <Markdown> holds Markdown: a string, or a file the page imports.',
    'Line 1: <Markdown> could not read /project/src/Gone.md.',
    "Line 1: <Markdown> holds a file imported as text (`import readme from './README.md?raw'`), and `intro` of copy.ts is not one.",
  ]);
});

test('prose passes as it is, and a piece of the author’s JSX is its inline story in a frame', async () => {
  assert.deepEqual(
    await article([
      { type: 'prose', html: '<p>Hello</p>' },
      { type: 'inline', n: 1 },
      block('Meta', { of: { $stories: 'example-button' } }),
    ]),
    [
      { type: 'prose', html: '<p>Hello</p>' },
      {
        type: 'frame',
        story: { id: 'example-button--docs-inline-1', name: 'Docs inline 1', height: 120 },
        inline: true,
      },
    ],
  );
});

test('a story that `of` names: in a canvas with its code open or left out, with nothing around it, and only as it is written', async () => {
  const of = { $story: 'example-button--large' };
  const large = { id: 'example-button--large', name: 'Large', height: 68 };
  assert.deepEqual(
    await article([
      block('Canvas', { of, sourceState: 'shown' }),
      block('Canvas', { of, sourceState: 'none' }),
      block('Story', { of }),
      block('Source', { of }),
      block('Source', { code: 'npm install' }),
    ]),
    [
      {
        type: 'canvas',
        story: large,
        code: code('export const Large = meta.story();'),
        open: true,
      },
      { type: 'canvas', story: large },
      { type: 'frame', story: large },
      {
        type: 'source',
        code: code('export const Large = meta.story();'),
        storyId: 'example-button--large',
      },
      { type: 'source', code: code('npm install') },
    ],
  );
});

test('every story of the page’s component, the first one too unless it is left out, under a heading of its own', async () => {
  const names = async (props: Record<string, unknown>) =>
    (await article([block('Stories', props)])).flatMap((part) =>
      part.type === 'canvas'
        ? [part.story.name]
        : part.type === 'heading'
          ? [`h${part.level} ${part.text}`]
          : [],
    );
  assert.deepEqual(await names({}), ['h2 Stories', 'h3 Primary', 'Primary', 'h3 Large', 'Large']);
  assert.deepEqual(await names({ title: 'All of them', includePrimary: false }), [
    'h2 All of them',
    'h3 Large',
    'Large',
  ]);
  // A title that is data and no text.
  assert.deepEqual(
    (await names({ title: { toString: 1 }, includePrimary: false }))[0],
    'h2 Stories',
  );
});

test('a name is text and never HTML, and the inline stories of a page are not among its stories', async () => {
  assert.deepEqual(
    await article([block('Title'), block('Stories', { includePrimary: false })], {
      title: 'Example/<Button>',
    }),
    [
      { type: 'heading', level: 1, text: '<Button>' },
      { type: 'heading', level: 2, text: 'Stories', id: 'stories' },
      { type: 'heading', level: 3, text: 'Large', id: 'anchor--example-button--large' },
      { type: 'prose', html: '<p>For a **big** moment.</p>' },
      {
        type: 'canvas',
        story: { id: 'example-button--large', name: 'Large', height: 68 },
        code: code('export const Large = meta.story();'),
      },
    ],
  );
});

test('what cannot be shown is said in its place: a block that is not one, a story that is not there, a page without a component', async () => {
  const messages = async (parts: DocsPart[], page?: Partial<DocsEntry>) =>
    (await article(parts, page)).map((part) =>
      part.type === 'problem' ? part.message : part.type,
    );
  assert.deepEqual(await messages([block('Gallery', {}, 7)]), [
    '<Gallery> on line 7: there is no such block.',
  ]);
  assert.deepEqual(await messages([block('Canvas', { of: { $story: 'example-button--gone' } })]), [
    'Line 1: <Canvas of> does not name a story of the project.',
  ]);
  assert.match(
    (await messages([block('Primary')], { of: undefined }))[0],
    /<Primary> shows a story of the page's component, and this page is not a component's/,
  );
  assert.match(
    (await messages([block('ArgTypes')], { of: undefined }))[0],
    /<ArgTypes> shows the props of the page's component, and this page is not a component's/,
  );
  // A prop that is data and names nothing, and a name that every object has.
  assert.deepEqual(
    await messages(
      ['Canvas', 'Story', 'Source', 'Controls'].map((name) => block(name, { of: null })),
    ),
    ['Canvas', 'Story', 'Source', 'Controls'].map(
      (name) => `Line 1: <${name} of> does not name a story of the project.`,
    ),
  );
  assert.deepEqual(await messages([block('constructor', {}, 3), block('__proto__', {}, 4)]), [
    '<constructor> on line 3: there is no such block.',
    '<__proto__> on line 4: there is no such block.',
  ]);
  // What the split said is wrong stays where it stood.
  assert.deepEqual(await messages([{ type: 'problem', message: 'Said by the split.' }]), [
    'Said by the split.',
  ]);
});
