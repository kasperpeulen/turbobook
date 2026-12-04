// The sidebar tree as a flat list in reading order. The server and the browser render the open
// part of it by the same rules.

/** `r`oot section, `g`roup, `c`omponent, `d`ocs page, `s`tory. */
export type RowType = 'r' | 'g' | 'c' | 'd' | 's';
/**
 * [id, name, type, depth, tags]. Kept this short on purpose: the list has every row there is.
 * Only a page has tags, and only the ones the tag filter offers. (`null`: what JSON has for a
 * place in a list that holds nothing.)
 */
export type Row = [id: string, name: string, type: RowType, depth: number, tags?: string[] | null];

export const isLeaf = (row: Row) => row[2] === 'd' || row[2] === 's';

/** The row above `index` that it hangs under, or -1. */
function parentOf(rows: Row[], index: number) {
  for (let i = index - 1; i >= 0; i--) if (rows[i][3] < rows[index][3]) return i;
  return -1;
}

/** The ids of the branches above `id`. */
export function ancestors(rows: Row[], id: string | undefined): string[] {
  const path: string[] = [];
  for (let i = parentOf(rows, rows.findIndex((row) => row[0] === id)); i >= 0; i = parentOf(rows, i)) path.push(rows[i][0]);
  return path;
}

/** The names on the way to `id`, from the top, and its own. Nothing for a page that is not in the list. */
export function trail(rows: Row[], id: string | undefined): string[] {
  const names: string[] = [];
  for (let i = rows.findIndex((row) => row[0] === id); i >= 0; i = parentOf(rows, i)) names.unshift(rows[i][1]);
  return names;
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
export const leadingTo = (rows: Row[], id: string | undefined): Open => Object.fromEntries(ancestors(rows, id).map((branch) => [branch, true]));
/** Sections are open unless someone closed them, as in Storybook. Everything else is closed unless something opened it. */
export const isOpenIn = (open: Open) => (row: Row) => open[row[0]] ?? open[ALL] ?? row[2] === 'r';

/** The tag filter's name for "every docs page". It is a kind of page, not a tag someone wrote. */
export const DOCS_TAG = '_docs';
/** The tag filter of a query, as the router has parsed it: the parameter `tags` holds a comma-separated list. */
export const readTags = (search: { tags?: unknown }) => String(search.tags ?? '').split(',').filter(Boolean);

const hasTag = (row: Row, tag: string) => (tag === DOCS_TAG ? row[2] === 'd' : Boolean(row[4]?.includes(tag)));

/** The pages that have one of `tags`, and the branches that lead to them. No tags: everything. */
export function filterByTags(rows: Row[], tags: string[]): Row[] {
  if (tags.length === 0) return rows;
  const kept: Row[] = [];
  // The branches above the row at hand that are not kept yet. They are, once a page below them is.
  const pending: Row[] = [];
  for (const row of rows) {
    while (pending.length > 0 && pending.at(-1)![3] >= row[3]) pending.pop();
    if (!isLeaf(row)) pending.push(row);
    else if (tags.some((tag) => hasTag(row, tag))) kept.push(...pending.splice(0), row);
  }
  return kept;
}

/** How many pages each tag is on, for the filter's menu. */
export function countTags(rows: Row[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) for (const tag of row[2] === 'd' ? [DOCS_TAG] : (row[4] ?? [])) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return counts;
}

/**
 * The page to go to from `current`: the next or previous page, or the first page of the next or
 * previous component. A page that is not under a component counts as a component of its own.
 */
export function neighbour(rows: Row[], current: string | undefined, step: 1 | -1, by: 'page' | 'component'): Row | undefined {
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
