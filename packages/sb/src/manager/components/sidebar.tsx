import { memo, useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { ancestors, filterByTags, isLeaf, neighbour, readTags, visibleRows, type Row, type Sidebar as SidebarData } from '../../shared/tree.ts';
import { useShortcuts } from '../shortcuts.ts';
import { Search } from './sidebar/search.tsx';
import { SettingsMenu } from './sidebar/settings-menu.tsx';
import { TagFilter } from './sidebar/tag-filter.tsx';
import { Tree } from './sidebar/tree.tsx';

/** The Storybook mark. */
export const Logo = ({ className = 'size-5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
    <path
      fill="#FF4785"
      d="M16.71.243l-.12 2.71a.18.18 0 00.29.15l1.06-.8.9.7a.18.18 0 00.28-.14l-.1-2.76 1.33-.1a1.2 1.2 0 011.279 1.2v21.596a1.2 1.2 0 01-1.26 1.2l-16.096-.72a1.2 1.2 0 01-1.15-1.16l-.75-19.797a1.2 1.2 0 011.13-1.27L16.7.222zM13.64 9.3c0 .47 3.16.24 3.59-.08 0-3.2-1.72-4.89-4.859-4.89-3.15 0-4.899 1.72-4.899 4.29 0 4.45 5.999 4.53 5.999 6.959 0 .7-.32 1.1-1.05 1.1-.96 0-1.35-.49-1.3-2.16 0-.36-3.649-.48-3.769 0-.27 4.03 2.23 5.2 5.099 5.2 2.79 0 4.969-1.49 4.969-4.18 0-4.77-6.099-4.64-6.099-6.999 0-.97.72-1.1 1.13-1.1.45 0 1.25.07 1.19 1.87z"
    />
  </svg>
);

type Props = { data: SidebarData; current?: string; panel: string };

/** The branches that lead to a page, as open. */
const leadingTo = (rows: Row[], id: string | undefined) => Object.fromEntries(ancestors(rows, id).map((branch) => [branch, true]));
/** Sections are open unless someone closed them. Everything else is closed unless something opened it. */
const isOpenIn = (open: Record<string, boolean>) => (row: Row) => open[row[0]] ?? row[2] === 'r';

/**
 * The search field, the tag filter, the tree and the settings menu. The server renders the rows
 * that are open for the current page; the full list arrives next to the scripts and replaces them
 * without a visible change.
 */
export const Sidebar = memo(function Sidebar({ data, current, panel }: Props) {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const tags = readTags(new URLSearchParams(search)).join(',');
  // What the server sent for a page is filtered already. The full list is filtered here.
  const rows = useMemo(() => (data.partial ? data.rows : filterByTags(data.rows, tags.split(',').filter(Boolean))), [data, tags]);

  // What is open is derived from the page, so the server and the browser agree without storing it:
  // the branches that lead to the page. On top of that, what was opened or closed by hand, in memory.
  const [open, setOpen] = useState(() => leadingTo(rows, current));
  const [shown, setShown] = useState(current);
  if (shown !== current) {
    // Going to another page opens the way to it, and leaves the rest as it was: no row moves under the pointer.
    setShown(current);
    setOpen((before) => ({ ...before, ...leadingTo(rows, current) }));
  }
  const visible = useMemo(() => visibleRows(rows, isOpenIn(open)), [rows, open]);
  const toggle = useCallback((row: Row) => setOpen((before) => ({ ...before, [row[0]]: !isOpenIn(before)(row) })), []);
  /** Every branch open, or every branch below the sections closed. */
  const setAll = (value: boolean) => setOpen(Object.fromEntries(rows.filter((row) => !isLeaf(row) && (value || row[2] !== 'r')).map((row) => [row[0], value])));

  // Args belong to one story. The tag filter and the toolbar's settings travel along.
  const kept = new URLSearchParams(search);
  kept.delete('args');
  const keptSearch = kept.size > 0 ? `?${kept}` : '';
  const href = (row: Row) => (row[2] === 'd' ? `/docs/${row[0]}${keptSearch}` : `/story/${row[0]}/${panel}${keptSearch}`);
  const go = (row: Row | undefined) => row && navigate(href(row));
  const settings = (page: string) => ({ pathname: `/settings/${page}`, search: keptSearch });
  // A settings page goes back to the page it was opened from.
  const from: string | undefined = pathname.startsWith('/settings/') ? state?.from : pathname + search;

  useShortcuts({
    prevStory: () => go(neighbour(rows, current, -1, 'page')),
    nextStory: () => go(neighbour(rows, current, 1, 'page')),
    prevComponent: () => go(neighbour(rows, current, -1, 'component')),
    nextComponent: () => go(neighbour(rows, current, 1, 'component')),
    collapseAll: () => setAll(false),
    expandAll: () => setAll(true),
    aboutPage: () => navigate(settings('about'), { state: { from } }),
    shortcutsPage: () => navigate(settings('shortcuts'), { state: { from } }),
  });

  return (
    <nav className="bg-sidebar flex h-full w-[300px] shrink-0 flex-col" aria-label="Stories" data-testid="sidebar">
      <div className="flex h-[74px] shrink-0 items-center gap-1.5 pr-3 pl-5">
        <Logo />
        <span className="text-[17px] font-bold tracking-tight">Storybook</span>
        <SettingsMenu settings={settings} from={from} />
      </div>
      <Search rows={rows} current={current} href={href} tools={<TagFilter rows={data.rows} />}>
        <Tree rows={visible} current={current} isOpen={isOpenIn(open)} onToggle={toggle} href={href} />
      </Search>
    </nav>
  );
});
