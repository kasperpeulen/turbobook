import { SHOWN } from '../../turbobook/.turbobook/fixtures.ts';
import { inManager, NOT_IN_FRAMES } from '../../turbobook/.turbobook/in-manager.tsx';
import preview from '../../turbobook/.turbobook/preview.tsx';
import type { ArticlePart } from './api.ts';
import DocsPage from './docs.tsx';

const ID = 'example-button--docs';
const page = (parts: ArticlePart[], title = 'Example/Button') => ({ ...NOT_IN_FRAMES, ...inManager({ path: 'docs/$docsId', url: `/docs/${ID}`, answers: { [`docs/${ID}`]: { title, parts } } }) });

const PROPS = [
  { name: 'label', description: 'The text of the button.', required: true, type: 'string', kind: 'string' as const },
  { name: 'primary', description: 'Is this the principal call to action on the page?', required: false, type: 'boolean', kind: 'boolean' as const, defaultValue: 'false' },
  { name: 'size', description: 'How large should the button be?', required: false, type: "'small' | 'medium' | 'large'", kind: 'enum' as const, defaultValue: "'medium'" },
  { name: 'onClick', description: '', required: false, type: '() => void', kind: 'function' as const },
];
const SIZES = `export const Sizes = meta.story({\n  render: (args) => SIZES.map((size) => <Button key={size} {...args} size={size} />),\n});`;

const meta = preview.meta({
  title: 'Pages/Docs',
  component: DocsPage,
  decorators: [(Story) => <div className="flex h-[720px] flex-col">{Story()}</div>],
  parameters: {
    layout: 'fullscreen',
    ...page([
      { type: 'heading', level: 1, text: 'Button' },
      { type: 'prose', html: '<p>Primary UI component for user interaction.</p>' },
      // A story of this Turbobook itself: the frame shows its page, at the height the server knows.
      { type: 'canvas', story: { id: SHOWN, name: 'Variants', height: 104 } },
      { type: 'props', props: PROPS },
      { type: 'heading', level: 2, text: 'Stories' },
      { type: 'canvas', story: { id: 'shadcn-button--sizes', name: 'Sizes', height: 68 }, code: SIZES },
    ]),
  },
});

/** The page a component tagged `autodocs` gets: its name, its first story, its props, then every other story with its code under it. A story is its own page in a frame. */
export const Generated = meta.story({
  play: async ({ canvas, expect }) => {
    expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('Button');
    expect(canvas.getAllByTestId('docs-story')).toHaveLength(2);
    expect(canvas.getByTitle('Sizes')).toHaveAttribute('height', '68');
    expect(canvas.getByRole('link', { name: 'Open Sizes in a new tab' })).toHaveAttribute('href', expect.stringContaining('/preview/shadcn-button--sizes/'));
  },
});

/** A page somebody wrote in MDX: what Markdown says arrives as HTML, and between it a story in its frame and a piece of code. */
export const Written = meta.story({
  parameters: page(
    [
      { type: 'prose', html: '<h1>Introduction</h1><p>A page of <strong>prose</strong> with <em>emphasis</em>, <code>code</code> and <a href="https://storybook.js.org">a link</a>.</p><h2>A second heading</h2><ul><li>One thing</li><li>Another, with <code>code</code></li><li>A third</li></ul>' },
      { type: 'frame', story: { id: SHOWN, name: 'Variants', height: 104 } },
      { type: 'prose', html: '<h3>A third heading</h3>' },
      { type: 'source', code: "import preview from '../.turbobook/preview';\n\nexport const Primary = meta.story({ args: { primary: true } });" },
      { type: 'prose', html: '<p>And a closing paragraph.</p>' },
    ],
    'Introduction',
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
    expect(canvas.getByRole('alert')).toHaveTextContent('There is no story "example-button--tertiary".');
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
