// Runs on the server: which args of this story are functions, as its last run reported them. The
// calls themselves only exist in the browser, once the story runs, so the panel reads the log from
// what the story page reports.
import { data, type LoaderArgs } from 'sb/manager';

import { handlersOf } from './handlers.ts';

export async function loader({ params, context }: LoaderArgs) {
  const story = await context.story(params.storyId!);
  if (!story) throw data(`There is no story "${params.storyId}".`, { status: 404 });
  return { handlers: handlersOf(story.prepared) };
}

export type ActionsData = Awaited<ReturnType<typeof loader>>;
