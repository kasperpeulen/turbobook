import { memo, useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { Link } from 'react-router';

import { isLeaf, type Row } from '../../../shared/tree.ts';

type RowProps = { row: Row; to?: string; open?: boolean; current: boolean; line: boolean; tabbable: boolean; onToggle: (row: Row) => void };

/** One element per row. Its icon, its chevron and its guide lines are CSS (see `.sb-row`). */
const TreeRow = memo(function TreeRow({ row, to, open, current, line, tabbable, onToggle }: RowProps) {
  const [, name, type, depth] = row;
  const shared = { className: 'sb-row', 'data-type': type, 'data-depth': depth || undefined, 'data-line': line || undefined, tabIndex: tabbable ? 0 : -1 };
  if (to === undefined) {
    return (
      <button type="button" aria-expanded={open} onClick={() => onToggle(row)} {...shared}>
        {name}
      </button>
    );
  }
  return (
    <Link to={to} discover="none" aria-current={current ? 'page' : undefined} {...shared}>
      {name}
    </Link>
  );
});

const depthOf = (row: Element) => Number((row as HTMLElement).dataset.depth ?? 0);

/** The arrow keys walk the rows that are on screen. Right and left open and close, or step in and out. */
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
  else if (event.key === 'ArrowLeft') for (to = row.previousElementSibling; to && depthOf(to) >= depthOf(row); ) to = to.previousElementSibling;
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
  const placed = useRef(false);

  // The first page arrives with the selected row in the middle: that is CSS (`scroll-initial-target`).
  // The same scroll from here ends the hold of that property. Without it the browser keeps the row
  // in the middle, and a branch that opens above it would push the rows away under the pointer.
  // After that, a selection that moves out of sight (a shortcut, a search result) is brought back in.
  useEffect(() => {
    tree.current?.querySelector('[aria-current]')?.scrollIntoView({ block: placed.current ? 'nearest' : 'center' });
    placed.current = true;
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
    <div ref={tree} id="storybook-explorer-tree" className="sb-tree" style={{ '--line-depth': depth } as CSSProperties} onKeyDown={onKeyDown}>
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
  );
}
