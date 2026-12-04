// Runs on the server: which args of this story are actions. The calls themselves only exist in
// the browser, once the story runs, so the log is added there (see `clientLoader` in the panel).
import { data, type LoaderArgs } from 'sb/manager';

export async function loader({ params, context }: LoaderArgs) {
  const story = (await context.index()).entries.get(params.storyId!);
  if (story?.type !== 'story') throw data(`There is no story "${params.storyId}".`, { status: 404 });
  const handlers = Object.entries(story.args)
    .filter(([, value]) => typeof value === 'object' && value !== null && '$action' in value)
    .map(([name]) => name);
  return { handlers };
}

export type ActionsData = Awaited<ReturnType<typeof loader>>;
