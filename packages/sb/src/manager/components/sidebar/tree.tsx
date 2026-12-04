import { memo, useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { Link } from 'react-router';

import { isLeaf, type Row } from '../../../shared/tree.ts';

type RowProps = { row: Row; to?: string; open?: boolean; current: boolean; line: boolean; tabbable: boolean; onToggle: (row: Row) => void };

/**
 * One element per row. Its icon, its chevron and its guide lines are CSS (see `.sb-row`). To a
 * screen reader it is an item of a tree: it has a level, and it is open or closed (a branch) or
 * selected or not (a page). It stays a link or a button underneath, so a page opens in a new tab
 * like any link.
 */
const TreeRow = memo(function TreeRow({ row, to, open, current, line, tabbable, onToggle }: RowProps) {
  const [, name, type, depth] = row;
  const shared = { role: 'treeitem', 'aria-level': depth + 1, className: 'sb-row', style: { '--depth': depth } as CSSProperties, 'data-type': type, 'data-line': line || undefined, tabIndex: tabbable ? 0 : -1 };
  if (to === undefined) {
    return (
      <button type="button" aria-expanded={open} onClick={() => onToggle(row)} {...shared}>
        {name}
      </button>
    );
  }
  return (
    <Link to={to} discover="none" aria-selected={current} {...shared}>
      {name}
    </Link>
  );
});

const SELECTED = '[aria-selected=true]';
/**
 * A page arrives with its selected row in the middle of the tree, in every browser, and nothing
 * moves afterwards. The server cannot say where that is: it does not know how high the tree will
 * be. So this script stands where the tree ends in the server's HTML, and waits for the first
 * layout that gives the tree a box. A resize observer hears of that layout before it is painted,
 * and nothing is laid out twice. A tree whose sidebar is hidden gets its box, and its place, when
 * the sidebar is shown. (CSS can say the same, `scroll-initial-target`, but only Chromium knows it.)
 */
const PLACE = `(t=>new ResizeObserver((e,o)=>{if(t.clientHeight){o.disconnect();t.querySelector('${SELECTED}')?.scrollIntoView({block:'center'})}}).observe(t))(document.currentScript.previousElementSibling)`;

const levelOf = (row: Element) => Number(row.getAttribute('aria-level'));

/** The keys of a tree: the arrows walk the rows that are on screen, right and left open and close, or step in and out. */
function onKeyDown(event: KeyboardEvent<HTMLElement>) {
  const row = (event.target as HTMLElement).closest('.sb-row') as HTMLElement | null;
  if (!row || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const open = row.getAttribute('aria-expanded');
  let to: Element | null = null;
  if (event.key === 'ArrowDown') to = row.nextElementSibling;
  else if (event.key === 'ArrowUp') to = row.previousElementSibling;
  else if (event.key === 'Home') to = row.parentElement!.firstElementChild;
  else if (event.key === 'End') to = row.parentElement!.lastElementChild;
  else if (event.key === 'ArrowRight' && open === 'false') row.click();
  else if (event.key === 'ArrowRight' && open === 'true') to = row.nextElementSibling;
  else if (event.key === 'ArrowLeft' && open === 'true') row.click();
  else if (event.key === 'ArrowLeft') for (to = row.previousElementSibling; to && levelOf(to) >= levelOf(row); ) to = to.previousElementSibling;
  // Enter opens a link by itself, the space bar does not.
  else if (event.key === ' ' && open === null) row.click();
  else return;
  event.preventDefault();
  (to as HTMLElement | null)?.focus();
}

type Props = {
  /** The rows on screen, in order. */
  rows: Row[];
  current?: string;
  isOpen: (row: Row) => boolean;
  onToggle: (row: Row) => void;
  href: (row: Row) => string;
};

export function Tree({ rows, current, isOpen, onToggle, href }: Props) {
  const tree = useRef<HTMLDivElement>(null);

  // A selection that moves out of sight (a shortcut, a search result) is brought back in.
  useEffect(() => {
    tree.current?.querySelector(SELECTED)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  // The guide line that stays visible: the one the selected page shares with its siblings.
  const at = rows.findIndex((row) => row[0] === current);
  const depth = at < 0 ? 0 : rows[at][3];
  let from = at;
  let to = at;
  if (depth > 0) {
    while (from > 0 && rows[from - 1][3] >= depth) from--;
    while (to < rows.length - 1 && rows[to + 1][3] >= depth) to++;
  }

  return (
    <>
      <div ref={tree} id="storybook-explorer-tree" role="tree" aria-label="Stories" className="sb-tree" style={{ '--line-depth': depth } as CSSProperties} onKeyDown={onKeyDown}>
        {rows.map((row, index) => (
          <TreeRow
            key={row[0]}
            row={row}
            to={isLeaf(row) ? href(row) : undefined}
            open={isLeaf(row) ? undefined : isOpen(row)}
            current={index === at}
            line={depth > 0 && index >= from && index <= to}
            // One stop for the Tab key: the selected row, or the first one when the selection is not on screen.
            tabbable={index === Math.max(at, 0)}
            onToggle={onToggle}
          />
        ))}
      </div>
      <script dangerouslySetInnerHTML={{ __html: PLACE }} />
    </>
  );
}
