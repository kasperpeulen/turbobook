import { memo, useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { ALL, filterByTags, isOpenIn, leadingTo, neighbour, readTags, visibleRows, type Row, type Sidebar as SidebarData } from '../../shared/tree.ts';
import { useLinkSearch } from '../session.ts';
import { useShortcuts } from '../shortcuts.ts';
import { Brand } from './brand.tsx';
import { Search } from './sidebar/search.tsx';
import { SettingsMenu } from './sidebar/settings-menu.tsx';
import { TagFilter } from './sidebar/tag-filter.tsx';
import { Tree } from './sidebar/tree.tsx';

type Props = { data: SidebarData; current?: string; panel: string };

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

  // What is open is derived from the page, by the same rule as on the server, so the two agree
  // without storing it: the branches that lead to the page. On top of that, what was opened or
  // closed by hand, in memory.
  const [open, setOpen] = useState(() => leadingTo(rows, current));
  const [shown, setShown] = useState(current);
  if (shown !== current) {
    // Going to another page opens the way to it, and leaves the rest as it was: no row moves under the pointer.
    setShown(current);
    setOpen((before) => ({ ...before, ...leadingTo(rows, current) }));
  }
  const visible = useMemo(() => visibleRows(rows, isOpenIn(open)), [rows, open]);
  const toggle = useCallback((row: Row) => setOpen((before) => ({ ...before, [row[0]]: !isOpenIn(before)(row) })), []);

  // The globals, the tag filter and the toolbar's settings travel along. Args belong to one story: a link to a story has the args that story has.
  const linkSearch = useLinkSearch();
  const href = (row: Row) => (row[2] === 'd' ? `/docs/${row[0]}${linkSearch()}` : `/story/${row[0]}/${panel}${linkSearch(row[0])}`);
  const go = (row: Row | undefined) => row && navigate(href(row));
  const settings = (page: string) => ({ pathname: `/settings/${page}`, search: linkSearch() });
  // A settings page goes back to the page it was opened from.
  const from: string | undefined = pathname.startsWith('/settings/') ? state?.from : pathname + search;

  useShortcuts({
    prevStory: () => go(neighbour(rows, current, -1, 'page')),
    nextStory: () => go(neighbour(rows, current, 1, 'page')),
    prevComponent: () => go(neighbour(rows, current, -1, 'component')),
    nextComponent: () => go(neighbour(rows, current, 1, 'component')),
    // Collapse all is the tree nobody touched, without the way to the page: the sections, and nothing below them.
    collapseAll: () => setOpen({}),
    // Expand all is one entry, so it also holds for rows that arrive later.
    expandAll: () => setOpen({ [ALL]: true }),
    aboutPage: () => navigate(settings('about'), { state: { from } }),
    shortcutsPage: () => navigate(settings('shortcuts'), { state: { from } }),
  });

  return (
    <nav className="flex min-h-0 flex-1 flex-col" aria-label="Stories" data-testid="sidebar">
      <Brand>
        <SettingsMenu settings={settings} from={from} />
      </Brand>
      <Search rows={rows} current={current} href={href} tools={<TagFilter rows={data.rows} />}>
        <Tree rows={visible} current={current} isOpen={isOpenIn(open)} onToggle={toggle} href={href} />
      </Search>
    </nav>
  );
});
