// Runs on the server. The props come from React component meta (TypeScript). The story's own args,
// argTypes and parameters are what its last run reported, so a spread, an imported fixture or a
// computed value is there like any literal. No story code runs in the manager for this panel.
import { data, type LoaderArgs } from 'sb/manager';

import { controlsOf } from './rows.ts';

export async function loader({ params, context }: LoaderArgs) {
  const story = await context.story(params.storyId!);
  if (!story) throw data(`There is no story "${params.storyId}".`, { status: 404 });
  const component = story.component && (await context.component(story.component));
  const props = component?.props ?? [];
  // The props go along: the story page of the tab reports the story too, and what it says is newer.
  return { ...controlsOf(props, story.prepared), props };
}

export type ControlsData = Awaited<ReturnType<typeof loader>>;
