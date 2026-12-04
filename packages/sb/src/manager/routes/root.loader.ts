import type { Declared, LoaderArgs } from '../../shared/server-api.ts';
import { filterByTags, isOpenIn, leadingTo, readTags, visibleRows, type Sidebar } from '../../shared/tree.ts';

/**
 * The sidebar. For a page it returns the rows that page shows: what its tag filter leaves, and of
 * that what is open. So the document does not grow with the number of stories. Asked for on its
 * own (`_data/root.json`), it returns every row.
 */
async function sidebar({ params, request, pattern, context }: LoaderArgs): Promise<Sidebar> {
  const { rows, entries } = await context.index();
  // On its own, the sidebar is asked for at the root. So is the front page, which only redirects.
  if (pattern === '/') return { rows, partial: false };
  const current = Object.values(params).find((value) => value && entries.has(value));
  const filtered = filterByTags(rows, readTags(new URL(request.url).searchParams));
  return { rows: visibleRows(filtered, isOpenIn(leadingTo(filtered, current))), partial: true };
}

/** What every page has: the sidebar, and what is declared in Node, which is the toolbar's tools and the globals a story starts with. */
export type RootData = Sidebar & { declared: Declared };

export const loader = async (args: LoaderArgs): Promise<RootData> => ({ ...(await sidebar(args)), declared: await args.context.declared() });
