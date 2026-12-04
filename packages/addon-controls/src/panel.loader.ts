// Runs on the server. The props come from React component meta (TypeScript), and the story's own
// args and argTypes from its file. No docgen code, and no story code, has to run in the preview for this panel.
import { data, type LoaderArgs } from 'sb/manager';

import { ownArgs, toRows } from './rows.ts';

export async function loader({ params, context }: LoaderArgs) {
  const story = (await context.index()).entries.get(params.storyId!);
  if (story?.type !== 'story') throw data(`There is no story "${params.storyId}".`, { status: 404 });
  return { rows: toRows(story.component ? await context.props(story.component) : [], story), args: ownArgs(story) };
}

export type ControlsData = Awaited<ReturnType<typeof loader>>;
