// The sidebar tree as a flat list in reading order. Shared by the server (which renders the open
// part of it) and the browser (which opens and closes the rest).

/** `r`oot section, `g`roup, `c`omponent, `d`ocs page, `s`tory. */
export type RowType = 'r' | 'g' | 'c' | 'd' | 's';
/** [id, name, type, depth]. Kept this short on purpose: every page carries the rows that are open on it. */
export type Row = [id: string, name: string, type: RowType, depth: number];

export type Sidebar = {
  rows: Row[];
  /** True when `rows` holds only what is open for the current page. The full list follows. */
  partial: boolean;
};

export const isLeaf = (row: Row) => row[2] === 'd' || row[2] === 's';

/** The ids of the branches above `id`. */
export function ancestors(rows: Row[], id: string | undefined): string[] {
  const index = rows.findIndex((row) => row[0] === id);
  const path: string[] = [];
  for (let i = index, depth = index < 0 ? 0 : rows[index][3]; i >= 0 && depth > 0; i--) {
    if (rows[i][3] < depth) {
      path.push(rows[i][0]);
      depth = rows[i][3];
    }
  }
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

/** Sections are open by default, as in Storybook. Everything else opens when it leads to the current page. */
export function openByDefault(rows: Row[], current: string | undefined) {
  const path = new Set(ancestors(rows, current));
  return (row: Row) => row[2] === 'r' || path.has(row[0]);
}
