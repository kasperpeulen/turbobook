import { redirect } from 'react-router';

import type { LoaderArgs } from '../../shared/server-api.ts';
import { isLeaf } from '../../shared/tree.ts';

/** Storybook's front page is its first page. */
export async function loader({ request, context }: LoaderArgs) {
  const { rows } = await context.index();
  const first = rows.find(isLeaf);
  if (!first) throw new Response('No stories found.', { status: 404 });
  return redirect((await context.href(first[0])) + new URL(request.url).search);
}
