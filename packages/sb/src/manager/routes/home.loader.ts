import { redirect } from 'react-router';

import type { LoaderArgs } from '../../shared/server-api.ts';

/** Storybook's front page is its first page. */
export async function loader({ context }: LoaderArgs) {
  const { rows } = await context.index();
  if (rows.length === 0) throw new Response('No stories found.', { status: 404 });
  return redirect(await context.href(rows[0][4]));
}
