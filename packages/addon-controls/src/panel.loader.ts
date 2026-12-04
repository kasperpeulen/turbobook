// Runs on the server. The props come from React component meta (TypeScript). The story's own args,
// argTypes and parameters are what its last run reported, so a spread, an imported fixture or a
// computed value is there like any literal. No story code runs in the manager for this panel.
import { data, decodeValue, type LoaderArgs } from 'sb/manager';

import { ownArgs, toRows, type Own } from './rows.ts';

export async function loader({ params, context }: LoaderArgs) {
  const story = await context.story(params.storyId!);
  if (!story) throw data(`There is no story "${params.storyId}".`, { status: 404 });
  const component = story.component && (await context.component(story.component));
  // Until the story has run, there is what the component's types say and nothing of the story's own.
  const { args = {}, argTypes = {}, parameters = {} } = story.prepared ?? {};
  const own = decodeValue({ args, argTypes, parameters }) as Own;
  return { rows: toRows(component?.props ?? [], own), args: ownArgs(own) };
}

export type ControlsData = Awaited<ReturnType<typeof loader>>;
