import { redirect } from 'react-router';

import type { LoaderArgs } from '../../shared/server-api.ts';

/** A story without a panel in its URL opens the first panel, with the args and globals the URL has. */
export async function loader({ params, request, context }: LoaderArgs) {
  return redirect((await context.href(params.storyId!)) + new URL(request.url).search);
}
