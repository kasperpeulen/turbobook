import { ROWS, STATUSES } from '../../../.turbobook/fixtures.ts';
import { at, inManager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { countStatuses } from '../../shared/tree.ts';
import { Sidebar } from './sidebar.tsx';

const meta = preview.meta({
  title: 'Sidebar/Sidebar',
  component: Sidebar,
  parameters: {
    layout: 'fullscreen',
    ...inManager({ url: '/story/example-button--primary?panel=actions' }),
  },
  decorators: [
    (Story) => (
      <div className="bg-sidebar border-border flex h-[560px] w-[300px] flex-col border-r">
        {Story()}
      </div>
    ),
  ],
  args: {
    rendered: {
      rows: ROWS,
      statuses: STATUSES,
      counts: countStatuses(ROWS, STATUSES),
      partial: false,
    },
    rows: ROWS,
    statuses: STATUSES,
    current: 'example-button--primary',
  },
});

/** The way to the open page is open, the sections too. A branch is a button that opens and closes, a page is a link. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, loaded }) => {
    expect(canvas.getByRole('treeitem', { name: 'Primary' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // A branch that is closed has no rows under it.
    expect(canvas.queryByRole('treeitem', { name: 'Logged In' })).toBeNull();
    await userEvent.click(canvas.getByRole('treeitem', { name: 'Header' }));
    expect(canvas.getByRole('treeitem', { name: 'Header' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    // A link to a story keeps the panel that is open: the query that says it.
    await userEvent.click(canvas.getByRole('treeitem', { name: 'Logged In' }));
    const { pathname, search } = loaded.manager.router.history.location;
    expect([pathname, search]).toEqual(['/story/example-header--logged-in', '?panel=actions']);
  },
});

/** The arrow keys walk the rows; right and left open and close a branch, or step in and out of it. */
export const WithTheKeyboard = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    canvas.getByRole('treeitem', { name: 'Primary' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(canvas.getByRole('treeitem', { name: 'Secondary' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(canvas.getByRole('treeitem', { name: 'Button' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(canvas.getByRole('treeitem', { name: 'Button' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await userEvent.keyboard('{End}');
    expect(canvas.getByRole('treeitem', { name: 'Login' })).toHaveFocus();
  },
});

/** A docs page is open. */
export const OnADocsPage = meta.story({
  parameters: inManager({ url: '/docs/introduction--docs' }),
  args: { current: 'introduction--docs' },
});

/** The tag filter is in the URL: only the stories with that tag are left, and the branches that lead to them. */
export const Filtered = meta.story({
  parameters: inManager({
    url: at('/story/example-button--secondary', { tags: 'play-fn' }),
  }),
  args: { current: 'example-button--secondary' },
  play: ({ canvas, expect }) => {
    expect(canvas.queryByRole('treeitem', { name: 'Primary' })).toBeNull();
    expect(canvas.getByRole('button', { name: 'Tag filters' })).toHaveAttribute(
      'data-active',
      'true',
    );
  },
});

/** What the server renders for a page: the rows that are open, and no more. The rest arrives next to the scripts. */
export const AsTheServerSendsIt = meta.story({
  args: {
    rendered: {
      rows: ROWS.filter(
        (row) =>
          row[3] === 0 ||
          row[0].startsWith('example-button') ||
          ['example-forms', 'example-header'].includes(row[0]),
      ),
      statuses: STATUSES,
      counts: countStatuses(ROWS, STATUSES),
      partial: true,
    },
    rows: undefined,
    statuses: undefined,
  },
});

export const NoStories = meta.story({
  args: {
    rendered: { rows: [], statuses: {}, counts: {}, partial: false },
    rows: [],
    statuses: {},
    current: undefined,
  },
});

/** The first stop of the Tab key is a link past the sidebar, to the page. It shows while it has the focus. */
export const SkipToContent = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.tab();
    const skip = canvas.getByRole('link', { name: 'Skip to content' });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#turbobook-main');
  },
});
