import { redirect } from 'react-router';

import type { LoaderArgs } from '../../shared/server-api.ts';

/** A story without a panel in its URL opens the first panel. */
export async function loader({ params, context }: LoaderArgs) {
  return redirect(await context.href(params.storyId!));
}
