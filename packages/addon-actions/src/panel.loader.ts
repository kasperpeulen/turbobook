// Runs on the server: which args of this story are functions, as its last run reported them. The
// calls themselves only exist in the browser, once the story runs, so the log is added there (see
// `clientLoader` in the panel).
import { data, type LoaderArgs } from 'sb/manager';

export async function loader({ params, context }: LoaderArgs) {
  const story = await context.story(params.storyId!);
  if (!story) throw data(`There is no story "${params.storyId}".`, { status: 404 });
  const handlers = Object.entries(story.prepared?.args ?? {})
    .filter(([, value]) => typeof value === 'object' && value !== null && '$fn' in value)
    .map(([name]) => name);
  return { handlers };
}

export type ActionsData = Awaited<ReturnType<typeof loader>>;
