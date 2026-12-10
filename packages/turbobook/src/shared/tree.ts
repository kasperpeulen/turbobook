// The sidebar tree as a flat list in reading order. Shared by the server (which renders the open
// part of it) and the browser (which opens and closes the rest).
import { STATUS_ORDER, type Status, type Statuses } from './contracts.ts';

/** `r`oot section, `g`roup, `c`omponent, `d`ocs page, `s`tory. */
export type RowType = 'r' | 'g' | 'c' | 'd' | 's';
/**
 * [id, name, type, depth, tags]. Kept this short on purpose: every page carries the rows that are
 * open on it. Only a page has tags, and only the ones the tag filter offers. (`null`: what JSON
 * has for a place in a list that holds nothing.)
 */
export type Row = [id: string, name: string, type: RowType, depth: number, tags?: string[] | null];

/**
 * What a page shows of the sidebar: the rows its filter leaves, and of those what is open, each
 * with the status it shows (`rowStatuses`). It is what the server renders. Every row and every
 * status are two lists of their own, which the browser fetches.
 */
export type Sidebar = {
  rows: Row[];
  statuses: Statuses;
  /** How many stories have each status, over every row: the page shows the counts before it has the lists. */
  counts: Partial<Record<Status, number>>;
  /** The server made this for a page: the browser is told to fetch the two lists next to its scripts. */
  partial: boolean;
};

export const isLeaf = (row: Row) => row[2] === 'd' || row[2] === 's';

/** The row above `index` that it hangs under, or -1. */
function parentOf(rows: Row[], index: number) {
  for (let i = index - 1; i >= 0; i--) if (rows[i][3] < rows[index][3]) return i;
  return -1;
}

/** The ids of the branches above `id`. */
export function ancestors(rows: Row[], id: string | undefined): string[] {
  const path: string[] = [];
  for (
    let i = parentOf(
      rows,
      rows.findIndex((row) => row[0] === id),
    );
    i >= 0;
    i = parentOf(rows, i)
  )
    path.push(rows[i][0]);
  return path;
}

/** The rows on screen: every row whose branches above it are all open. */
export function visibleRows(rows: Row[], isOpen: (row: Row) => boolean): Row[] {
  const visible: Row[] = [];
  let closedAt = Infinity;
  for (const row of rows) {
    if (row[3] > closedAt) continue;
    closedAt = Infinity;
    visible.push(row);
    if (!isLeaf(row) && !isOpen(row)) closedAt = row[3];
  }
  return visible;
}

/** Which branches are open, by id. Under `ALL`: what a branch is that has no entry of its own. */
export type Open = Record<string, boolean>;
/** No row has this id. */
export const ALL = '*';
/** The branches that lead to a page, as open. It is what a page shows before anyone touched the tree. */
export const leadingTo = (rows: Row[], id: string | undefined): Open =>
  Object.fromEntries(ancestors(rows, id).map((branch) => [branch, true]));
/** Sections are open unless someone closed them, as in Storybook. Everything else is closed unless something opened it. */
export const isOpenIn = (open: Open) => (row: Row) => open[row[0]] ?? open[ALL] ?? row[2] === 'r';

/** The tag filter's name for "every docs page". It is a kind of page, not a tag someone wrote. */
export const DOCS_TAG = '_docs';

/**
 * What narrows the sidebar, as the URL says it: `?tags=` and `?status=`, each a comma-separated
 * list of words. A word asks for the pages that have it, and with `!` in front for those that do
 * not, as a story's own `tags` say it (`!autodocs`). A page is shown when it has one of the words a
 * list asks for (any, when it asks for none) and none of those it leaves out. An empty list asks
 * for nothing.
 */
export type Filter = { tags: Word<string>[]; statuses: Word<Status>[] };
/** A word of the filter: a tag or a status, or with `!` its opposite. */
export type Word<T extends string> = T | `!${T}`;
/** The statuses that need someone's attention. The sidebar can be narrowed to them, and a row shows them at all times. */
export const LOUD: Status[] = ['error', 'warning'];
/** A list in the URL: `?tags=a,b`. The router reads a value that looks like a number as one. */
const list = (value: unknown) =>
  (typeof value === 'string' || typeof value === 'number' ? String(value) : '')
    .split(',')
    .filter(Boolean);
/** What a word is about, without its `!`. */
export const bare = <T extends string>(word: Word<T>) =>
  (word.startsWith('!') ? word.slice(1) : word) as T;
export const isLeftOut = (word: string) => word.startsWith('!');
/** The filter of a query, as the router has parsed it. A status nobody can choose is no word of it. */
export const readFilter = (search: { tags?: unknown; status?: unknown }): Filter => {
  const statuses = list(search.status);
  return {
    tags: list(search.tags),
    statuses: LOUD.flatMap((status): Word<Status>[] =>
      statuses.includes(status) ? [status] : statuses.includes(`!${status}`) ? [`!${status}`] : [],
    ),
  };
};

const hasTag = (row: Row, tag: string) =>
  tag === DOCS_TAG ? row[2] === 'd' : Boolean(row[4]?.includes(tag));

/** Whether a page passes one list of the filter, given what it has. */
const passes = (words: string[], has: (thing: string) => boolean) =>
  (words.every(isLeftOut) || words.some((word) => !isLeftOut(word) && has(word))) &&
  !words.some((word) => isLeftOut(word) && has(bare(word)));

/** The pages a filter leaves, and the branches that lead to them. A filter that asks for nothing leaves everything. */
export function filterRows(
  rows: Row[],
  { tags, statuses: wanted }: Filter,
  statuses: Statuses,
): Row[] {
  if (tags.length === 0 && wanted.length === 0) return rows;
  const kept: Row[] = [];
  // The branches above the row at hand that are not kept yet. They are, once a page below them is.
  const pending: Row[] = [];
  for (const row of rows) {
    while (pending.length > 0 && pending.at(-1)![3] >= row[3]) pending.pop();
    if (!isLeaf(row)) pending.push(row);
    else if (
      passes(tags, (tag) => hasTag(row, tag)) &&
      passes(wanted, (status) => statuses[row[0]] === status)
    )
      kept.push(...pending.splice(0), row);
  }
  return kept;
}

/**
 * What `rows` shows of a page: the rows that are on screen when the branches that lead to `current`
 * are open, and the status each of them shows. The server makes a page from this.
 */
export function shownOf(
  rows: Row[],
  statuses: Statuses,
  current: string | undefined,
): Pick<Sidebar, 'rows' | 'statuses'> {
  const shown = visibleRows(rows, isOpenIn(leadingTo(rows, current)));
  const marks = rowStatuses(rows, statuses);
  return {
    rows: shown,
    statuses: Object.fromEntries(shown.flatMap(([id]) => (marks[id] ? [[id, marks[id]]] : []))),
  };
}

/**
 * The status every row shows: a story its own, and a component or a group the worst among the
 * stories below it in `rows`. So a branch says what is under it as the tree is filtered. A section
 * says nothing: it is a heading.
 */
export function rowStatuses(rows: Row[], statuses: Statuses): Statuses {
  const shown: Statuses = {};
  const worse = (a: Status | undefined, b: Status) =>
    a === undefined || STATUS_ORDER.indexOf(b) < STATUS_ORDER.indexOf(a) ? b : a;
  // The branches above the row at hand.
  const above: Row[] = [];
  for (const row of rows) {
    while (above.length > 0 && above.at(-1)![3] >= row[3]) above.pop();
    if (!isLeaf(row)) above.push(row);
    const status = statuses[row[0]];
    if (row[2] !== 's' || !status) continue;
    shown[row[0]] = status;
    for (const [id, , type] of above) if (type !== 'r') shown[id] = worse(shown[id], status);
  }
  return shown;
}

/** The stories below a branch, in reading order: what a run of a component or a group is of. */
export function storiesBelow(rows: Row[], id: string): string[] {
  const at = rows.findIndex((row) => row[0] === id);
  const below: string[] = [];
  for (let index = at + 1; at >= 0 && index < rows.length && rows[index][3] > rows[at][3]; index++)
    if (rows[index][2] === 's') below.push(rows[index][0]);
  return below;
}

/** How many stories have each status: what the filter's menu and the test widget count. */
export function countStatuses(rows: Row[], statuses: Statuses): Partial<Record<Status, number>> {
  const counts: Partial<Record<Status, number>> = {};
  for (const [id] of rows) if (statuses[id]) counts[statuses[id]] = (counts[statuses[id]] ?? 0) + 1;
  return counts;
}

/** How many pages each tag is on, for the filter's menu. */
export function countTags(rows: Row[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows)
    for (const tag of row[2] === 'd' ? [DOCS_TAG] : (row[4] ?? []))
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return counts;
}

/**
 * The page to go to from `current`: the next or previous page, or the first page of the next or
 * previous component. A page that is not under a component counts as a component of its own.
 */
export function neighbour(
  rows: Row[],
  current: string | undefined,
  step: 1 | -1,
  by: 'page' | 'component',
): Row | undefined {
  const group = (index: number) => {
    const parent = by === 'component' ? parentOf(rows, index) : -1;
    return parent >= 0 && rows[parent][2] === 'c' ? parent : index;
  };
  const from = rows.findIndex((row) => row[0] === current);
  // From a page that is not in the tree (a settings page, a page the tag filter hides): the first page.
  if (from < 0) return rows.find(isLeaf);
  let to = from + step;
  while (rows[to] && (!isLeaf(rows[to]) || group(to) === group(from))) to += step;
  // Going back arrives at the first page of that component, not its last.
  while (step < 0 && to > 0 && isLeaf(rows[to - 1]) && group(to - 1) === group(to)) to--;
  return rows[to];
}

/**
 * The first story of a docs page's component, the page's own row being the one before it: what the
 * toolbar offers there is that story's parameters (the component's), as Storybook's docs page has
 * its component's. A page that is no component's has none.
 */
export function firstStoryOf(rows: Row[], docsId: string): string | undefined {
  const at = rows.findIndex(([id]) => id === docsId);
  if (at === -1) return undefined;
  const depth = rows[at][3];
  for (const [id, , type, rowDepth] of rows.slice(at + 1)) {
    if (rowDepth !== depth) return undefined;
    if (type === 's') return id;
  }
  return undefined;
}
