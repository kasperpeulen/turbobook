import type { ReactNode } from 'react';

import { SHOWN } from '../../../.turbobook/fixtures.ts';
import { inManager, NOT_IN_FRAMES } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import type { ArticlePart, StoryCode, TocEntry } from './api.ts';
import DocsPage from './docs.tsx';

const ID = 'example-button--docs';
/** A docs component of a project, as its manager file would export it. */
function Callout({ tone = 'note', children }: { tone?: 'note' | 'warning'; children?: ReactNode }) {
  if (tone !== 'note' && tone !== 'warning')
    throw new Error(`There is no tone ${JSON.stringify(tone)}.`);
  return (
    <aside
      role="note"
      className={
        tone === 'warning'
          ? 'my-6 rounded-md border border-amber-300 bg-amber-50 px-4 text-amber-950'
          : 'border-border bg-muted my-6 rounded-md border px-4'
      }
    >
      {children}
    </aside>
  );
}
const components = { '.turbobook/manager.tsx': { Callout } };
const page = (
  parts: ArticlePart[],
  { title = 'Example/Button', toc = [] }: { title?: string; toc?: TocEntry[] } = {},
) => ({
  ...NOT_IN_FRAMES,
  ...inManager({
    path: 'docs/$docsId',
    url: `/docs/${ID}`,
    answers: { [`docs/${ID}`]: { title, parts, toc } },
    components,
  }),
});
/** Code as the server colours it: Shiki's HTML. Here one colour, which is enough for a story of the page. `edit`: it is how a story is drawn, and can be edited. */
const code = (text: string, edit?: StoryCode['edit']): StoryCode => ({
  text,
  ...(edit && { edit }),
  html: `<pre class="shiki" style="color:light-dark(#24292e, #ffffff);background-color:light-dark(#ffffff, #16181d)"><code>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre>`,
});

const PROPS = [
  {
    name: 'label',
    description: 'The text of the button.',
    required: true,
    type: 'string',
    kind: 'string' as const,
  },
  {
    name: 'primary',
    description: 'Is this the principal call to action on the page?',
    required: false,
    type: 'boolean',
    kind: 'boolean' as const,
    defaultValue: 'false',
  },
  {
    name: 'size',
    description: 'How large should the button be?',
    required: false,
    type: "'small' | 'medium' | 'large'",
    kind: 'enum' as const,
    defaultValue: "'medium'",
  },
  {
    name: 'onClick',
    description: '',
    required: false,
    type: '() => void',
    kind: 'function' as const,
  },
];
const VARIANTS = `(args) => (\n  <div className="flex gap-3">\n    {VARIANTS.map((variant) => (\n      <Button key={variant} {...args} variant={variant}>\n        {variant}\n      </Button>\n    ))}\n  </div>\n)`;
const SIZES = `(args) => SIZES.map((size) => <Button key={size} {...args} size={size} />)`;

const meta = preview.meta({
  title: 'Pages/Docs',
  component: DocsPage,
  decorators: [(Story) => <div className="flex h-[720px] flex-col">{Story()}</div>],
  parameters: {
    layout: 'fullscreen',
    ...page(
      [
        { type: 'heading', level: 1, text: 'Button' },
        { type: 'prose', html: '<p>Primary UI component for user interaction.</p>' },
        // A story of this Turbobook itself: the frame shows its page, at the height the server knows.
        { type: 'subtitle', text: 'Something to click, and something to do' },
        // A story of this Turbobook itself: the frame shows its page, at the height the server knows. The first story has its toolbar.
        {
          type: 'canvas',
          story: { id: SHOWN, name: 'Variants', height: 104 },
          toolbar: true,
          code: code(VARIANTS, 'function'),
        },
        { type: 'props', props: PROPS },
        { type: 'heading', level: 2, text: 'Stories', id: 'stories' },
        { type: 'heading', level: 3, text: 'Sizes', id: 'anchor--shadcn-button--sizes' },
        {
          type: 'canvas',
          story: { id: 'shadcn-button--sizes', name: 'Sizes', height: 68 },
          code: code(SIZES, 'function'),
        },
      ],
      {
        toc: [
          { id: 'stories', text: 'Stories', level: 2 },
          { id: 'anchor--shadcn-button--sizes', text: 'Sizes', level: 3 },
        ],
      },
    ),
  },
});

/** The page a component tagged `autodocs` gets: its name, its first story with its toolbar, its props, then every other story with its code under it. A story is its own page in a frame. */
export const Generated = meta.story({
  play: async ({ canvas, canvasElement, expect, userEvent, waitFor }) => {
    expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('Button');
    expect(canvas.getAllByTestId('docs-story')).toHaveLength(2);
    expect(canvas.getByTitle('Sizes')).toHaveAttribute('height', '68');
    // Only the first story has its toolbar, as in Storybook.
    expect(canvas.getAllByRole('group', { name: 'Story tools' })).toHaveLength(1);
    expect(canvas.getByRole('link', { name: 'Open canvas in new tab' })).toHaveAttribute(
      'href',
      expect.stringContaining(`/preview/${SHOWN}/`),
    );
    // Under a story stands how it is drawn, one expression, always.
    expect(canvas.getAllByTestId('docs-source')[0]).toHaveTextContent('(args) => (');
    expect(canvas.queryByRole('button', { name: /(Show|Hide) code/ })).toBeNull();
    // It is an editor, and the story follows what is typed there: here the story is given one button.
    // The editor is loaded when code is first shown, which on a machine that is busy takes a while.
    const editor = await canvas.findByRole(
      'textbox',
      { name: 'Code of Variants' },
      { timeout: 5000 },
    );
    const type = async (text: string) => {
      await userEvent.click(editor);
      await userEvent.keyboard('{Control>}a{/Control}');
      await userEvent.paste(text);
    };
    await type('() => <Button>Typed here</Button>');
    const story = canvas.getByTitle<HTMLIFrameElement>('Variants');
    const shows = (text: string | RegExp) =>
      waitFor(() => expect(story.contentDocument?.body).toHaveTextContent(text), {
        timeout: 5000,
      });
    await shows(/^Typed here$/);
    // What does not compile is said next to the code, and the story stays as it was.
    await type('() => <Button>Typed');
    expect(await canvas.findByRole('alert')).toHaveTextContent('This does not compile');
    await shows(/^Typed here$/);
    // Reset is the story as its file has it.
    await userEvent.click(canvas.getAllByRole('button', { name: 'Reset' })[0]);
    await shows('destructive');
    expect(canvas.queryByRole('alert')).toBeNull();
    // The table of contents links to the headings. It stands beside the page only where the page is at its full width, which a story's frame is not, so it is read off the page.
    const links = [...canvasElement.querySelectorAll('aside.turbobook-toc a')].map((link) =>
      link.getAttribute('href'),
    );
    expect(links).toEqual(['#stories', '#anchor--shadcn-button--sizes']);
  },
});

/** Zooming a story scales what is shown, and its frame stays as tall as it was: nothing below it moves. */
export const Zoomed = meta.story({
  play: async ({ canvas, expect, userEvent }) => {
    const box = canvas.getAllByTestId('docs-story')[0];
    const before = box.getBoundingClientRect().height;
    // What the server said (104), or what the story page in the frame measured since, when it was quicker.
    const height = Number(canvas.getByTitle('Variants').getAttribute('height'));
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }));
    expect(canvas.getByTitle('Variants')).toHaveAttribute(
      'height',
      String(Math.round(height * 0.8)),
    );
    expect(box.getBoundingClientRect().height).toBe(before);
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom out' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom out' }));
    expect(box.getBoundingClientRect().height).toBe(before);
    await userEvent.click(canvas.getByRole('button', { name: 'Reset zoom' }));
    expect(canvas.getByTitle('Variants')).toHaveAttribute('height', String(height));
  },
});

/** A docs component of the project's own: the manager draws it, with what it holds, Markdown, a story and the app's JSX in a frame, inside it. */
export const WithADocsComponent = meta.story({
  parameters: page([
    { type: 'heading', level: 1, text: 'Button' },
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Callout',
      props: { tone: 'warning' },
      line: 7,
      children: [
        {
          type: 'prose',
          html: '<p>Use a link to go somewhere. <strong>A button does something.</strong></p>',
        },
        { type: 'frame', story: { id: SHOWN, name: 'Variants', height: 104 } },
      ],
    },
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Callout',
      props: {},
      line: 13,
      children: [{ type: 'prose', html: 'One line of <em>text</em>.' }],
    },
  ]),
  play: ({ canvas, expect }) => {
    const [warning, note] = canvas.getAllByRole('note');
    expect(warning).toHaveTextContent('A button does something.');
    expect(warning).toContainElement(canvas.getByTestId('docs-frame'));
    expect(note).toHaveTextContent('One line of text.');
  },
});

/** A docs component that throws, one the manager does not have, and one of a module it does not link: each says so where it stands, and the page is drawn. */
export const WithABrokenDocsComponent = meta.story({
  parameters: page([
    { type: 'heading', level: 1, text: 'Button' },
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Callout',
      props: { tone: 'loud' },
      line: 7,
      children: [],
    },
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Tabs',
      props: {},
      line: 9,
      children: [],
    },
    {
      type: 'component',
      module: '.turbobook/other.tsx',
      name: 'Callout',
      props: {},
      line: 11,
      children: [],
    },
    { type: 'prose', html: '<p>The rest of the page.</p>' },
  ]),
  play: ({ canvas, expect }) => {
    const [threw, missing, unlinked] = canvas.getAllByRole('alert');
    expect(threw).toHaveTextContent('<Callout> on line 7 threw: There is no tone "loud".');
    expect(missing).toHaveTextContent('<Tabs> on line 9: .turbobook/manager.tsx exports no Tabs.');
    expect(unlinked).toHaveTextContent(
      '<Callout> on line 11: the manager does not link .turbobook/other.tsx.',
    );
    expect(canvas.getByText('The rest of the page.')).toBeVisible();
  },
});

/** A page somebody wrote in MDX: what Markdown says arrives as HTML, and between it a story in its frame and a piece of code. */
export const Written = meta.story({
  parameters: page(
    [
      {
        type: 'prose',
        html: '<h1>Introduction</h1><p>A page of <strong>prose</strong> with <em>emphasis</em>, <code>code</code> and <a href="https://storybook.js.org">a link</a>.</p><h2>A second heading</h2><ul><li>One thing</li><li>Another, with <code>code</code></li><li>A third</li></ul>',
      },
      { type: 'frame', story: { id: SHOWN, name: 'Variants', height: 104 } },
      { type: 'prose', html: '<h3>A third heading</h3>' },
      {
        type: 'source',
        code: code(
          "import preview from '../.turbobook/preview';\n\nexport const Primary = meta.story({ args: { primary: true } });",
        ),
      },
      { type: 'prose', html: '<p>And a closing paragraph.</p>' },
    ],
    { title: 'Introduction' },
  ),
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('Introduction');
    expect(canvas.getByTestId('docs-frame')).toBeVisible();
    expect(canvas.getByTestId('docs-source')).toHaveTextContent('meta.story');
  },
});

/** What a page cannot show it says, where it would be. And a component without props. */
export const WithWhatIsMissing = meta.story({
  parameters: page([
    { type: 'heading', level: 1, text: 'Button' },
    { type: 'problem', message: 'There is no story "example-button--tertiary".' },
    { type: 'props', props: [] },
  ]),
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('alert')).toHaveTextContent(
      'There is no story "example-button--tertiary".',
    );
    expect(canvas.getByText('This component has no props.')).toBeVisible();
  },
});

/** A story no browser has measured yet: its frame has a default height. */
export const AStoryOfUnknownHeight = meta.story({
  parameters: page([
    { type: 'heading', level: 1, text: 'Button' },
    { type: 'heading', level: 2, text: 'Stories' },
    { type: 'canvas', story: { id: SHOWN, name: 'Variants' } },
  ]),
});
