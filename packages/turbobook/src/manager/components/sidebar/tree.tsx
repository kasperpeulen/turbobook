import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import type { Status, Statuses } from '../../../shared/contracts.ts';
import { isLeaf, LOUD, type Row } from '../../../shared/tree.ts';
import { story } from '../../read.ts';
import type { Search } from '../../session.ts';
import { useShortcuts } from '../../shortcuts.ts';
import type { To } from '../sidebar.tsx';
import { StoryMenu } from './story-menu.tsx';

type RowProps = { row: Row; to?: string; search?: Search; status?: Status; menu: boolean; open?: boolean; current: boolean; place: number; of: number; line: boolean; tabbable: boolean; onToggle: (row: Row) => void; onMenu: (storyId: string, mark: HTMLElement) => void };

/** The keys that open a story's menu, as a row says them to a screen reader. */
const MENU_KEYS = 'Meta+Shift+U Control+Shift+U';

/**
 * A row is a link or a button. Its icon, its chevron and its guide lines are CSS (see `.turbobook-row`).
 * To a screen reader it is an item of a tree: it has a level and a place among the rows under the
 * same branch ("2 of 5"), and it is open or closed (a branch) or selected or not (a page). It stays
 * a link or a button underneath, so a page opens in a new tab like any link.
 *
 * At its end a row has a mark (`.turbobook-mark`): how the story's last run went, and on a component or a
 * group the worst of what is below. A story's mark is also where its menu opens, so every story has
 * one, and the stylesheet decides when it shows.
 */
const TreeRow = memo(function TreeRow({ row, to, search, status, menu, open, current, place, of, line, tabbable, onToggle, onMenu }: RowProps) {
  const [, name, type, depth] = row;
  const said = { role: 'treeitem', 'aria-level': depth + 1, 'aria-posinset': place, 'aria-setsize': of };
  const shared = { ...said, className: 'turbobook-row', style: { '--depth': depth } as CSSProperties, 'data-type': type, 'data-line': line || undefined, tabIndex: tabbable ? 0 : -1 };
  if (to === undefined) {
    // A branch shows only what needs someone's attention.
    const below = LOUD.find((loud) => loud === status);
    return (
      <button type="button" aria-expanded={open} aria-description={below && `Worst status below: ${below}`} onClick={() => onToggle(row)} {...shared}>
        {name}
        {below && <span className="turbobook-mark" data-status={below} aria-hidden="true" />}
      </button>
    );
  }
  return (
    <Link to={to} search={search} aria-selected={current} aria-description={status && `Status: ${status}`} aria-keyshortcuts={type === 's' ? MENU_KEYS : undefined} {...shared}>
      {name}
      {/* A press on a story's mark is not a press on its link: the link leaves a click alone that something has taken. */}
      {type === 's' && <span className="turbobook-mark" data-status={status} data-open={menu || undefined} aria-hidden="true" onClick={(event) => (event.preventDefault(), onMenu(row[0], event.currentTarget))} />}
    </Link>
  );
});

/**
 * Where each row stands among the rows under the same branch: its place, and how many there are.
 * The rows are a flat list, so nothing else tells a screen reader which rows belong together.
 */
function places(rows: Row[]): [place: number, of: number][] {
  const result: [number, number][] = [];
  // The rows met so far that still wait for the end of their set, by depth.
  const sets: number[][] = [];
  const close = (depth: number) => {
    for (const set of sets.splice(depth)) set?.forEach((index, at) => (result[index] = [at + 1, set.length]));
  };
  rows.forEach((row, index) => {
    close(row[3] + 1);
    (sets[row[3]] ??= []).push(index);
  });
  close(0);
  return result;
}

const SELECTED = '[aria-selected=true]';
/** The id of the script below. The head of the page asks the browser not to paint before it (see `routes/root.tsx`). */
export const PLACED = 'turbobook-tree-placed';
/**
 * A page arrives with its selected row in the middle of the tree, in every browser, and nothing
 * moves afterwards. The server cannot say where that is: it does not know how high the tree will
 * be. So this script stands where the tree ends in the server's HTML, and waits for the first
 * layout that gives the tree a box. A resize observer hears of that layout before it is painted,
 * and nothing is laid out twice. A tree whose sidebar is hidden gets its box, and its place, when
 * the sidebar is shown. (CSS can say the same, `scroll-initial-target`, but only Chromium knows it.)
 * It scrolls the tree and nothing else: `scrollIntoView` goes on to everything around the tree
 * that can scroll, and a row near the end of a long tree moved the whole page with it.
 */
const PLACE = `(t=>new ResizeObserver((e,o)=>{if(t.clientHeight){o.disconnect();const r=t.querySelector('${SELECTED}')?.getBoundingClientRect();if(r)t.scrollTop+=r.top+r.height/2-t.getBoundingClientRect().top-t.clientHeight/2}}).observe(t))(document.currentScript.previousElementSibling)`;

const levelOf = (row: Element) => Number(row.getAttribute('aria-level'));

/** The keys of a tree: the arrows walk the rows that are on screen, right and left open and close, or step in and out. */
function onKeyDown(event: KeyboardEvent<HTMLElement>) {
  const row = (event.target as HTMLElement).closest('.turbobook-row') as HTMLElement | null;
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
  link: (row: Row) => To;
  /** The status each row shows, for every row that has one (`rowStatuses`). */
  statuses: Statuses;
};

export function Tree({ rows, statuses, current, isOpen, onToggle, link }: Props) {
  const tree = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  // One menu for the whole tree: it belongs to the story whose mark was pressed, and stands at that mark.
  const [menu, setMenu] = useState<{ storyId: string; mark: HTMLElement }>();
  /** The story whose menu was asked for last: an answer that comes late opens nothing. */
  const asked = useRef<string>(undefined);
  const openMenu = useCallback(
    (storyId: string, mark: HTMLElement) => {
      asked.current = storyId;
      // The menu says what the server knows of the story, so it opens once that is here. The pointer
      // was on the row first, and a link asks for its answers then: as a rule there is nothing to wait for.
      void queryClient.ensureQueryData(story(storyId)).then(() => asked.current === storyId && setMenu({ storyId, mark }), () => {});
    },
    [queryClient],
  );
  const closeMenu = () => {
    asked.current = undefined;
    setMenu(undefined);
  };

  // A selection that moves out of sight (a shortcut, a search result) is brought back in.
  useEffect(() => {
    tree.current?.querySelector(SELECTED)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const sets = useMemo(() => places(rows), [rows]);
  // The guide line that stays visible: the one the selected page shares with its siblings.
  const at = rows.findIndex((row) => row[0] === current);
  const depth = at < 0 ? 0 : rows[at][3];
  let from = at;
  let to = at;
  if (depth > 0) {
    while (from > 0 && rows[from - 1][3] >= depth) from--;
    while (to < rows.length - 1 && rows[to + 1][3] >= depth) to++;
  }

  useShortcuts({
    // Of the row that has the focus, or else of the page that is open. The rows are the tree's children, in order.
    storyMenu: () => {
      const focused = [...tree.current!.children].indexOf(document.activeElement!);
      const index = focused < 0 ? at : focused;
      const mark = tree.current!.children[index]?.querySelector<HTMLElement>('.turbobook-mark');
      if (rows[index]?.[2] === 's' && mark) openMenu(rows[index][0], mark);
    },
  });

  return (
    <>
      <div ref={tree} id="turbobook-explorer-tree" role="tree" aria-label="Stories" className="turbobook-tree" style={{ '--line-depth': depth } as CSSProperties} onKeyDown={onKeyDown}>
        {rows.map((row, index) => (
          <TreeRow
            key={row[0]}
            row={row}
            {...(isLeaf(row) && link(row))}
            status={statuses[row[0]]}
            menu={menu?.storyId === row[0]}
            open={isLeaf(row) ? undefined : isOpen(row)}
            current={index === at}
            place={sets[index][0]}
            of={sets[index][1]}
            line={depth > 0 && index >= from && index <= to}
            // One stop for the Tab key: the selected row, or the first one when the selection is not on screen.
            tabbable={index === Math.max(at, 0)}
            onToggle={onToggle}
            onMenu={openMenu}
          />
        ))}
      </div>
      <script id={PLACED} dangerouslySetInnerHTML={{ __html: PLACE }} />
      {menu && <StoryMenu {...menu} onClose={closeMenu} />}
    </>
  );
}
