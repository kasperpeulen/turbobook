import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { isLeaf, openByDefault, visibleRows, type Row, type Sidebar as SidebarData } from '../../shared/tree.ts';
import { useManager } from '../context.tsx';

/** The Storybook mark. */
const Logo = () => (
  <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden="true">
    <path
      fill="#FF4785"
      d="M16.71.243l-.12 2.71a.18.18 0 00.29.15l1.06-.8.9.7a.18.18 0 00.28-.14l-.1-2.76 1.33-.1a1.2 1.2 0 011.279 1.2v21.596a1.2 1.2 0 01-1.26 1.2l-16.096-.72a1.2 1.2 0 01-1.15-1.16l-.75-19.797a1.2 1.2 0 011.13-1.27L16.7.222zM13.64 9.3c0 .47 3.16.24 3.59-.08 0-3.2-1.72-4.89-4.859-4.89-3.15 0-4.899 1.72-4.899 4.29 0 4.45 5.999 4.53 5.999 6.959 0 .7-.32 1.1-1.05 1.1-.96 0-1.35-.49-1.3-2.16 0-.36-3.649-.48-3.769 0-.27 4.03 2.23 5.2 5.099 5.2 2.79 0 4.969-1.49 4.969-4.18 0-4.77-6.099-4.64-6.099-6.999 0-.97.72-1.1 1.13-1.1.45 0 1.25.07 1.19 1.87z"
    />
  </svg>
);

type Props = { data: SidebarData; current?: string; panel: string };

/**
 * The tree, the search field and the selection. The server renders the rows that are open for the
 * current page; the full list arrives next to the scripts and replaces them without a visible change.
 */
export const Sidebar = memo(function Sidebar({ data, current, panel }: Props) {
  const { rows } = data;
  const { search } = useLocation();
  // What the user opened or closed by hand, on top of what is open by default.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase();
    if (words) return rows.filter((row) => isLeaf(row) && `${row[0]} ${row[1]}`.toLowerCase().includes(words)).slice(0, 100);
    const byDefault = openByDefault(rows, current);
    return visibleRows(rows, (row) => toggled[row[0]] ?? byDefault(row));
  }, [rows, current, toggled, query]);

  const byDefault = openByDefault(rows, current);
  // Args belong to one story. The toolbar's settings travel along.
  const kept = new URLSearchParams(search);
  kept.delete('args');
  const keptSearch = kept.size > 0 ? `?${kept}` : '';
  const href = (row: Row) => (row[2] === 'd' ? `/docs/${row[0]}${keptSearch}` : `/story/${row[0]}/${panel}${keptSearch}`);

  return (
    <nav className="bg-sidebar flex h-full w-[300px] shrink-0 flex-col" aria-label="Stories" data-testid="sidebar">
      <div className="flex h-[74px] shrink-0 items-center gap-1.5 px-5">
        <Logo />
        <span className="text-[17px] font-bold tracking-tight">Storybook</span>
      </div>
      <div className="px-3 pb-4">
        <label className="border-input bg-background focus-within:ring-ring flex h-8 items-center gap-2 rounded-md border px-2 focus-within:ring-2">
          <span className="sb-icon sb-icon-search text-muted-foreground" aria-hidden="true" />
          <input
            ref={input}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find components"
            aria-label="Find components"
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          />
          <kbd className="text-muted-foreground font-sans text-[11px]">⌘ K</kbd>
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6" id="storybook-explorer-tree">
        {visible.map((row) => {
          const [id, name, type, depth] = row;
          if (isLeaf(row)) {
            return (
              <Link key={id} to={href(row)} discover="none" className="sb-row" data-type={type} data-depth={query ? undefined : depth} aria-current={id === current ? 'page' : undefined}>
                {name}
                {query && <span className="text-muted-foreground ml-auto truncate pl-2 text-[12px] font-normal">{id.split('--')[0]}</span>}
              </Link>
            );
          }
          const open = toggled[id] ?? byDefault(row);
          return (
            <button key={id} type="button" className="sb-row" data-type={type} data-depth={depth || undefined} aria-expanded={open} onClick={() => setToggled((state) => ({ ...state, [id]: !open }))}>
              {name}
            </button>
          );
        })}
        {query && visible.length === 0 && <p className="text-muted-foreground px-2 py-4 text-[13px]">No components found.</p>}
      </div>
    </nav>
  );
});
