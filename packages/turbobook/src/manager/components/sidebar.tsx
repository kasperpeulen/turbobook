import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import type { Statuses } from '../../shared/contracts.ts';
import {
  ALL,
  countStatuses,
  filterRows,
  storiesBelow,
  isOpenIn,
  leadingTo,
  neighbour,
  readFilter,
  rowStatuses,
  visibleRows,
  type Filter as RowFilter,
  type Row,
  type Sidebar as SidebarData,
} from '../../shared/tree.ts';
import { pathTo } from '../router.tsx';
import { useLinkSearch, type Search as Query } from '../session.ts';
import { useShortcuts } from '../shortcuts.ts';
import { Brand } from './brand.tsx';
import { Filter } from './sidebar/filter.tsx';
import { Search } from './sidebar/search.tsx';
import { SettingsMenu } from './sidebar/settings-menu.tsx';
import { TestWidget } from './sidebar/test-widget.tsx';
import { Tree } from './sidebar/tree.tsx';

type Props = {
  /** What the page came with: the rows it shows, each with the status it shows. */
  rendered: SidebarData;
  /** Every row, and the status of every story that has one, once the browser has fetched them. */
  rows?: Row[];
  statuses?: Statuses;
  current?: string;
};

/** Where a row leads, as a link takes it. */
export type To = { to: string; search: Query };

/**
 * The rows the tree shows, each with the status it shows. What the page came with is filtered
 * already; the two full lists take its place once both are here, by the same rules.
 */
function shownLists(
  rendered: SidebarData,
  all: Row[] | undefined,
  known: Statuses | undefined,
  filter: RowFilter,
): [rows: Row[], statuses: Statuses] {
  if (!all || !known) return [rendered.rows, rendered.statuses];
  const rows = filterRows(all, filter, known);
  return [rows, rowStatuses(rows, known)];
}

/**
 * The search field, the filter, the tree and the settings menu. The server renders the rows that
 * are open for the current page, each with the status it shows; the full lists arrive next to the
 * scripts and replace them without a visible change.
 */
export function Sidebar({ rendered, rows: all, statuses: known, current }: Props) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const href = useLocation({ select: (location) => location.href });
  const cameFrom = useLocation({ select: (location) => location.state.from });
  const navigate = useNavigate();
  const tags = useLocation({ select: (location) => String(location.search.tags ?? '') });
  const status = useLocation({ select: (location) => String(location.search.status ?? '') });
  const [rows, statuses] = shownLists(rendered, all, known, readFilter({ tags, status }));

  // What the test widget counts is every story, whatever the filter leaves. Until both lists are here it is what the page came with.
  const counts = all && known ? countStatuses(all, known) : rendered.counts;

  // A run of a component is of every story below it, whatever the filter leaves and whatever is open.
  const below = (id: string) => storiesBelow(all ?? rendered.rows, id);

  // What is open is derived from the page, by the same rule as on the server, so the two agree
  // without storing it: the branches that lead to the page. On top of that, what was opened or
  // closed by hand, in memory.
  const [open, setOpen] = useState(() => leadingTo(rows, current));
  // The page that is open, when the tree has it: a filter can leave it out.
  const here = rows.some((row) => row[0] === current) ? current : undefined;
  const [shown, setShown] = useState(here);
  if (shown !== here) {
    // Going to another page opens the way to it, and leaves the rest as it was: no row moves under
    // the pointer. So does a filter that brings the page back into the tree.
    setShown(here);
    setOpen((before) => ({ ...before, ...leadingTo(rows, here) }));
  }
  const visible = visibleRows(rows, isOpenIn(open));
  const toggle = (row: Row) =>
    setOpen((before) => ({ ...before, [row[0]]: !isOpenIn(before)(row) }));

  // The globals, the filter and the toolbar's settings travel along. Args belong to one story: a link to a story has the args that story has.
  const linkSearch = useLinkSearch();
  const link = (row: Row): To => ({
    to: pathTo(row),
    search: linkSearch(row[2] === 's' ? row[0] : undefined),
  });
  const go = (row: Row | undefined) => row && navigate(link(row));
  const settings = (page: string): To => ({ to: `/settings/${page}`, search: linkSearch() });
  // A settings page goes back to the page it was opened from.
  const from = pathname.startsWith('/settings/') ? cameFrom : href;

  useShortcuts({
    prevStory: () => go(neighbour(rows, current, -1, 'page')),
    nextStory: () => go(neighbour(rows, current, 1, 'page')),
    prevComponent: () => go(neighbour(rows, current, -1, 'component')),
    nextComponent: () => go(neighbour(rows, current, 1, 'component')),
    // Collapse all is the tree nobody touched, without the way to the page: the sections, and nothing below them.
    collapseAll: () => setOpen({}),
    // Expand all is one entry, so it also holds for rows that arrive later.
    expandAll: () => setOpen({ [ALL]: true }),
    aboutPage: () => navigate({ ...settings('about'), state: { from } }),
    shortcutsPage: () => navigate({ ...settings('shortcuts'), state: { from } }),
  });

  return (
    <nav className="flex min-h-0 flex-1 flex-col" aria-label="Stories" data-testid="sidebar">
      {/* The first stop of the Tab key, seen only while it has the focus: past the sidebar, to the page. */}
      {/* Once the page has come to life it moves the focus without writing `#turbobook-main` into the URL and the history. */}
      <a
        href="#turbobook-main"
        className="turbobook-skip"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('turbobook-main')?.focus();
        }}
      >
        Skip to content
      </a>
      <Brand>
        <SettingsMenu settings={settings} from={from} />
      </Brand>
      <Search
        rows={rows}
        current={current}
        link={link}
        tools={<Filter rows={all} statuses={known} />}
      >
        {rows.length === 0 && (tags || status) && (
          <p className="text-muted-foreground px-5 pb-3 text-[13px]" data-testid="sidebar-empty">
            The filter leaves no page.{' '}
            <Link
              to="."
              search={(before: Query) => ({ ...before, tags: undefined, status: undefined })}
              replace
              resetScroll={false}
              className="text-primary no-underline hover:underline"
            >
              Show everything
            </Link>
          </p>
        )}
        <Tree
          rows={visible}
          statuses={statuses}
          current={current}
          isOpen={isOpenIn(open)}
          onToggle={toggle}
          link={link}
          below={below}
        />
      </Search>
      <TestWidget counts={counts} />
    </nav>
  );
}
