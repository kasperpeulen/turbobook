// The server's half of the blocks: what the endpoint makes of a page's parts, over a stand-in for
// Turbobook's own data.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createApi, type DocsEntry, type DocsPart, type ServerApi, type StoryEntry } from 'turbobook/server';

import docs, { type ArticlePart } from './api.ts';

const story = (exportName: string, more: Partial<StoryEntry> = {}): StoryEntry => ({
  type: 'story',
  id: `example-button--${exportName.toLowerCase()}`,
  title: 'Example/Button',
  name: exportName,
  exportName,
  importPath: '/src/Button.stories.tsx',
  componentId: 'example-button',
  tags: [],
  line: 1,
  code: `export const ${exportName} = meta.story();`,
  component: { file: '/project/src/Button.tsx', exportName: 'Button', name: 'Button' },
  ...more,
});
const stories = [story('Primary'), story('Large', { description: 'For a **big** moment.' })];
const inline = story('Inline1', { id: 'example-button--docs-inline-1', name: 'Docs inline 1', importPath: '/src/Button.mdx', tags: ['inline'], code: undefined, component: undefined });
const block = (name: string, props: Record<string, unknown> = {}, line = 1) => ({ type: 'block', name, props, line }) as DocsPart;

/** The parts the endpoint answers with, for a page with these parts of its own (none: a generated page). */
async function article(parts?: DocsPart[], page: Partial<DocsEntry> = {}): Promise<ArticlePart[]> {
  const entry: DocsEntry = { type: 'docs', id: 'example-button--docs', title: 'Example/Button', name: 'Docs', importPath: '/src/Button.mdx', tags: [], of: 'example-button', parts, ...page };
  const asked: string[] = [];
  const turbobook = {
    index: async () => ({ entries: new Map([entry, ...stories, inline].map((item) => [item.id, item])), rows: [] }),
    docs: async (id: string) => (id === entry.id ? entry : undefined),
    story: async (id: string) => {
      asked.push(id);
      const found = [...stories, inline].find((item) => item.id === id);
      return found && { ...found, reports: { 'core/height': { value: { height: id.includes('inline') ? 120 : 68 } } }, prepared: { args: { label: 'Button' }, argTypes: {}, parameters: {} } };
    },
    component: async () => ({ description: 'A `button`.', props: [{ name: 'label', type: 'string', kind: ['string'], required: true }] }),
    markdown: async (text: string) => `<p>${text}</p>`,
  } as unknown as ServerApi;
  const app = createApi()
    .use(async (c, next) => (c.set('turbobook', turbobook), next()))
    .route('/', docs);
  const response = await app.request('/docs/example-button--docs');
  assert.equal(response.status, 200);
  return ((await response.json()) as { parts: ArticlePart[] }).parts;
}

test('a generated page is the same blocks: title, description, the first story, its controls, the other stories', async () => {
  const parts = await article();
  assert.deepEqual(parts.map((part) => part.type), ['heading', 'prose', 'canvas', 'controls', 'heading', 'heading', 'prose', 'canvas']);
  assert.deepEqual(parts[0], { type: 'heading', level: 1, text: 'Button' });
  assert.deepEqual(parts[1], { type: 'prose', html: '<p>A `button`.</p>' });
  // The first story has no name above it, and its height is what the server's browser measured.
  assert.deepEqual(parts[2], { type: 'canvas', story: { id: 'example-button--primary', name: '', height: 68 }, code: 'export const Primary = meta.story();' });
  assert.equal(parts[3].type === 'controls' && parts[3].storyId, 'example-button--primary');
  assert.deepEqual(parts[4], { type: 'heading', level: 2, text: 'Stories' });
  // A story's name is a heading that a link can point at, and its doc comment is Markdown.
  assert.deepEqual(parts[5], { type: 'heading', level: 3, text: 'Large', id: 'example-button--large' });
  assert.deepEqual(parts[6], { type: 'prose', html: '<p>For a **big** moment.</p>' });
});

test('prose passes as it is, and a piece of the author’s JSX is its inline story in a frame', async () => {
  assert.deepEqual(await article([{ type: 'prose', html: '<p>Hello</p>' }, { type: 'inline', n: 1 }, block('Meta', { of: { $stories: 'example-button' } })]), [
    { type: 'prose', html: '<p>Hello</p>' },
    { type: 'frame', story: { id: 'example-button--docs-inline-1', name: 'Docs inline 1', height: 120 } },
  ]);
});

test('a story that `of` names: in a canvas with its code open or left out, with nothing around it, and only as it is written', async () => {
  const of = { $story: 'example-button--large' };
  const large = { id: 'example-button--large', name: 'Large', height: 68 };
  assert.deepEqual(await article([block('Canvas', { of, sourceState: 'shown' }), block('Canvas', { of, sourceState: 'none' }), block('Story', { of }), block('Source', { of }), block('Source', { code: 'npm install' })]), [
    { type: 'canvas', story: large, code: 'export const Large = meta.story();', open: true },
    { type: 'canvas', story: large },
    { type: 'frame', story: large },
    { type: 'source', code: 'export const Large = meta.story();' },
    { type: 'source', code: 'npm install' },
  ]);
});

test('every story of the page’s component, the first one too unless it is left out, under a heading of its own', async () => {
  const names = async (props: Record<string, unknown>) => (await article([block('Stories', props)])).flatMap((part) => (part.type === 'canvas' ? [part.story.name] : part.type === 'heading' ? [`h${part.level} ${part.text}`] : []));
  assert.deepEqual(await names({}), ['h2 Stories', 'h3 Primary', 'Primary', 'h3 Large', 'Large']);
  assert.deepEqual(await names({ title: 'All of them', includePrimary: false }), ['h2 All of them', 'h3 Large', 'Large']);
  // A title that is data and no text.
  assert.deepEqual((await names({ title: { toString: 1 }, includePrimary: false }))[0], 'h2 Stories');
});

test('a name is text and never HTML, and the inline stories of a page are not among its stories', async () => {
  assert.deepEqual(await article([block('Title'), block('Stories', { includePrimary: false })], { title: 'Example/<Button>' }), [
    { type: 'heading', level: 1, text: '<Button>' },
    { type: 'heading', level: 2, text: 'Stories' },
    { type: 'heading', level: 3, text: 'Large', id: 'example-button--large' },
    { type: 'prose', html: '<p>For a **big** moment.</p>' },
    { type: 'canvas', story: { id: 'example-button--large', name: 'Large', height: 68 }, code: 'export const Large = meta.story();' },
  ]);
});

test('what cannot be shown is said in its place: a block that is not one, a story that is not there, a page without a component', async () => {
  const messages = async (parts: DocsPart[], page?: Partial<DocsEntry>) => (await article(parts, page)).map((part) => (part.type === 'problem' ? part.message : part.type));
  assert.deepEqual(await messages([block('Gallery', {}, 7)]), ['<Gallery> on line 7: there is no such block.']);
  assert.deepEqual(await messages([block('Canvas', { of: { $story: 'example-button--gone' } })]), ['<Canvas of> does not name a story of the project.']);
  assert.match((await messages([block('Primary')], { of: undefined }))[0], /<Primary> shows a story of the page's component, and this page is not a component's/);
  assert.match((await messages([block('ArgTypes')], { of: undefined }))[0], /<ArgTypes> shows the props of the page's component, and this page is not a component's/);
  // A prop that is data and names nothing, and a name that every object has.
  assert.deepEqual(await messages(['Canvas', 'Story', 'Source', 'Controls'].map((name) => block(name, { of: null }))), ['Canvas', 'Story', 'Source', 'Controls'].map((name) => `<${name} of> does not name a story of the project.`));
  assert.deepEqual(await messages([block('constructor', {}, 3), block('__proto__', {}, 4)]), ['<constructor> on line 3: there is no such block.', '<__proto__> on line 4: there is no such block.']);
  // What the split said is wrong stays where it stood.
  assert.deepEqual(await messages([{ type: 'problem', message: 'Said by the split.' }]), ['Said by the split.']);
});
