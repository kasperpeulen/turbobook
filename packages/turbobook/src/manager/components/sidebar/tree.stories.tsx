import { fn } from 'turbobook/test';

import { ROWS, STATUSES } from '../../../../.turbobook/fixtures.ts';
import preview from '../../../../.turbobook/preview.tsx';
import { ALL, isOpenIn, visibleRows, type Row } from '../../../shared/tree.ts';
import { Tree } from './tree.tsx';

const everything = isOpenIn({ [ALL]: true });
const link = (row: Row) => ({
  to: row[2] === 'd' ? `/docs/${row[0]}` : `/story/${row[0]}`,
  search: {},
});

const meta = preview.meta({
  title: 'Sidebar/Tree',
  component: Tree,
  decorators: [
    (Story) => <div className="bg-sidebar flex h-[560px] w-[300px] flex-col">{Story()}</div>,
  ],
  parameters: { layout: 'fullscreen' },
  args: {
    rows: visibleRows(ROWS, everything),
    statuses: {},
    current: 'example-forms-subscribe--subscribes',
    isOpen: everything,
    onToggle: fn(),
    link,
  },
});

/** Every kind of row, at every depth: a page of its own, a section, a group, a component, a docs page, a story. The line marks the rows next to the selected one. */
export const EveryRow = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const tree = canvas.getByRole('tree', { name: 'Stories' });
    expect(tree).toBeVisible();
    // To a screen reader a row has a level, and a place among the rows under the same branch.
    const selected = canvas.getByRole('treeitem', { name: 'Subscribes' });
    expect(selected).toHaveAttribute('aria-level', '4');
    expect(selected).toHaveAttribute('aria-posinset', '2');
    expect(selected).toHaveAttribute('aria-setsize', '3');
    // One row is a stop for the Tab key: the selected one.
    expect(canvas.getAllByRole('treeitem').filter((row) => row.tabIndex === 0)).toEqual([selected]);
    await userEvent.click(canvas.getByRole('treeitem', { name: 'Forms' }));
    expect(args.onToggle).toHaveBeenCalledWith(ROWS.find((row) => row[0] === 'example-forms'));
  },
});

/** A story that failed, or that something warns about, says so. One that passed has nothing to say. */
export const WithStatuses = meta.story({
  args: { statuses: STATUSES },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('treeitem', { name: 'Fails An Assertion' })).toHaveAttribute(
      'aria-description',
      'Status: error',
    );
    expect(canvas.getByRole('treeitem', { name: 'Large' })).toHaveAttribute(
      'aria-description',
      'Status: warning',
    );
    // A story that passed says so too; one that never ran says nothing.
    expect(canvas.getByRole('treeitem', { name: 'Primary' })).toHaveAttribute(
      'aria-description',
      'Status: success',
    );
    expect(canvas.getByRole('treeitem', { name: 'Secondary' })).not.toHaveAttribute(
      'aria-description',
    );
  },
});

const closed = isOpenIn({});
/** A tree nobody touched: the sections are open, and nothing below them. */
export const Collapsed = meta.story({
  args: { rows: visibleRows(ROWS, closed), isOpen: closed, current: undefined },
});

/** No page is selected: the first row is the stop for the Tab key. */
export const NothingSelected = meta.story({
  args: { current: undefined },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('treeitem', { name: 'Introduction' })).toHaveAttribute('tabindex', '0');
  },
});

const deep: Row[] = Array.from({ length: 9 }, (_, depth): Row => [
  `level-${depth}`,
  depth === 8
    ? 'A story nine levels down, with a name that does not fit the sidebar'
    : `Level ${depth + 1}`,
  depth === 8 ? 's' : depth === 0 ? 'r' : depth === 7 ? 'c' : 'g',
  depth,
]);
/** Any depth is indented, and a name that does not fit is cut short. */
export const DeepAndLong = meta.story({ args: { rows: deep, current: 'level-8' } });
