import { ROWS } from '../../../../.turbobook/fixtures.ts';
import preview from '../../../../.turbobook/preview.tsx';
import type { Row } from '../../../shared/tree.ts';
import { Search } from './search.tsx';

const link = (row: Row) => ({
  to: row[2] === 'd' ? `/docs/${row[0]}` : `/story/${row[0]}`,
  search: {},
});

const meta = preview.meta({
  title: 'Sidebar/Search',
  component: Search,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => <div className="bg-sidebar flex h-[420px] w-[300px] flex-col pt-4">{Story()}</div>,
  ],
  args: {
    rows: ROWS,
    current: 'example-button--primary',
    link,
    tools: null,
    children: (
      <p className="text-muted-foreground px-5 text-[13px]">
        The tree is here while nothing is searched for.
      </p>
    ),
  },
});

export const Empty = meta.story();

/** Every word has to be found, in a name or in the path above it. A component that is found stands for its stories. */
export const Found = meta.story({
  play: async ({ canvas, userEvent, expect, loaded }) => {
    const field = canvas.getByRole('combobox', { name: 'Find components' });
    await userEvent.type(field, 'butt');
    const results = await canvas.findByRole('listbox', { name: 'Search results' });
    expect(results).toHaveTextContent('Button');
    expect(canvas.queryByText('The tree is here while nothing is searched for.')).not.toBeVisible();
    // What matched is marked.
    expect(results.querySelector('mark')).toHaveTextContent('Butt');
    // Enter goes to the first result: a component leads to its first page.
    await userEvent.keyboard('{Enter}');
    expect(loaded.manager.router.history.location.pathname).toBe('/docs/example-button--docs');
  },
});

/** A word in the path narrows it down: "forms fail". */
export const FoundByItsPath = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.type(canvas.getByRole('combobox', { name: 'Find components' }), 'forms fail');
    expect(await canvas.findByRole('option', { name: /Fails An Assertion/ })).toHaveTextContent(
      'Example / Forms / Subscribe',
    );
    expect(canvas.getAllByRole('option')).toHaveLength(1);
  },
});

export const NothingFound = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.type(canvas.getByRole('combobox', { name: 'Find components' }), 'carousel');
    expect(await canvas.findByText('No components found')).toBeVisible();
    // Escape empties the field first.
    await userEvent.keyboard('{Escape}');
    expect(canvas.getByRole('combobox', { name: 'Find components' })).toHaveValue('');
  },
});

/** With the field in focus and nothing typed, the pages this browser opened last stand in for the tree. */
export const Recent = meta.story({
  beforeEach: () =>
    localStorage.setItem(
      'turbobook:recent',
      JSON.stringify([
        'example-header--logged-in',
        'pages-login--default',
        'example-button--primary',
      ]),
    ),
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: 'Find components' }));
    const list = await canvas.findByRole('listbox', { name: 'Recently opened' });
    // Not the page that is open.
    expect(
      [...list.querySelectorAll('[role=option]')].map(
        (option) => option.firstElementChild?.textContent,
      ),
    ).toEqual(['Logged In', 'Default']);
  },
});
