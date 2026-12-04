import { SHOWN } from '../../turbobook/.turbobook/fixtures.ts';
import { inManager, NOT_IN_FRAMES } from '../../turbobook/.turbobook/in-manager.tsx';
import preview from '../../turbobook/.turbobook/preview.tsx';
import type { DocsBlock } from './api.ts';
import DocsPage from './docs.tsx';

const ID = 'example-button--docs';
const page = (blocks: DocsBlock[], title = 'Example/Button') => ({ ...NOT_IN_FRAMES, ...inManager({ path: 'docs/$docsId', url: `/docs/${ID}`, answers: { [`docs/${ID}`]: { title, blocks } } }) });

const PROPS = [
  { name: 'label', description: 'The text of the button.', required: true, type: 'string', kind: 'string' as const },
  { name: 'primary', description: 'Is this the principal call to action on the page?', required: false, type: 'boolean', kind: 'boolean' as const, defaultValue: 'false' },
  { name: 'size', description: 'How large should the button be?', required: false, type: "'small' | 'medium' | 'large'", kind: 'enum' as const, defaultValue: "'medium'" },
  { name: 'onClick', description: '', required: false, type: '() => void', kind: 'function' as const },
];

const meta = preview.meta({
  title: 'Pages/Docs',
  component: DocsPage,
  decorators: [(Story) => <div className="flex h-[720px] flex-col">{Story()}</div>],
  parameters: {
    layout: 'fullscreen',
    ...page([
      { type: 'heading', level: 1, content: ['Button'] },
      { type: 'paragraph', content: ['Primary UI component for user interaction.'] },
      // A story of this Turbobook itself: the frame shows its page, at the height the server knows.
      { type: 'story', id: SHOWN, story: { id: SHOWN, name: '', height: 104 } },
      { type: 'props', props: PROPS },
      { type: 'heading', level: 2, content: ['Stories'] },
      { type: 'story', id: 'shadcn-button--sizes', story: { id: 'shadcn-button--sizes', name: 'Sizes', description: 'Every size, with a label and with an icon.', height: 68 } },
    ]),
  },
});

/** The page a component tagged `autodocs` gets: its description, its first story, its props, then every other story. A story is its own page in a frame. */
export const Generated = meta.story({
  play: async ({ canvas, expect }) => {
    expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('Button');
    expect(canvas.getAllByTestId('docs-story')).toHaveLength(2);
    expect(canvas.getByTitle('Sizes')).toHaveAttribute('height', '68');
    expect(canvas.getByRole('link', { name: 'Open Sizes in a new tab' })).toHaveAttribute('href', expect.stringContaining('/preview/shadcn-button--sizes/'));
  },
});

/** A page somebody wrote: everything Markdown has here. */
export const Written = meta.story({
  parameters: page(
    [
      { type: 'heading', level: 1, content: ['Introduction'] },
      { type: 'paragraph', content: ['A page of ', { type: 'strong', text: 'prose' }, ' with ', { type: 'em', text: 'emphasis' }, ', ', { type: 'code', text: 'code' }, ' and ', { type: 'link', text: 'a link', href: 'https://storybook.js.org' }, '.'] },
      { type: 'heading', level: 2, content: ['A second heading'] },
      { type: 'list', items: [['One thing'], ['Another, with ', { type: 'code', text: 'code' }], ['A third']] },
      { type: 'heading', level: 3, content: ['A third heading'] },
      { type: 'code', lang: 'ts', text: "import preview from '../.turbobook/preview';\n\nexport const Primary = meta.story({ args: { primary: true } });" },
      { type: 'heading', level: 4, content: ['A fourth heading'] },
      { type: 'paragraph', content: ['And a closing paragraph.'] },
    ],
    'Introduction',
  ),
});

/** A page that names a story that is not there says so, where the story would be. And a component without props. */
export const WithWhatIsMissing = meta.story({
  parameters: page([
    { type: 'heading', level: 1, content: ['Button'] },
    { type: 'story', id: 'example-button--tertiary' },
    { type: 'props', props: [] },
  ]),
  play: ({ canvas, expect }) => {
    expect(canvas.getByText('There is no story "example-button--tertiary".')).toBeVisible();
    expect(canvas.getByText('This component has no props.')).toBeVisible();
  },
});

/** A story no browser has measured yet: its frame has a default height. */
export const AStoryOfUnknownHeight = meta.story({
  parameters: page([
    { type: 'heading', level: 1, content: ['Button'] },
    { type: 'heading', level: 2, content: ['Stories'] },
    { type: 'story', id: SHOWN, story: { id: SHOWN, name: 'Variants' } },
  ]),
});
