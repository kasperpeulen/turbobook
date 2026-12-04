import type { LoaderArgs } from '../../shared/server-api.ts';
import { openByDefault, visibleRows, type Sidebar } from '../../shared/tree.ts';

/**
 * The sidebar. For a page it returns the rows that are open on that page, so the document does not
 * grow with the number of stories. Asked for on its own (`_data/root.json`), it returns every row.
 */
export async function loader({ params, context }: LoaderArgs): Promise<Sidebar> {
  const { rows, entries } = await context.index();
  const current = Object.values(params).find((value) => value && entries.has(value));
  if (!current) return { rows, partial: false };
  return { rows: visibleRows(rows, openByDefault(rows, current)), partial: true };
}
