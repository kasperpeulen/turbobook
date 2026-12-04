// Runs on the server. The props come from the renderer's component meta (TypeScript). The story's own args,
// argTypes and parameters are what its last run reported, so a spread, an imported fixture or a
// computed value is there like any literal. No story code runs in the manager for this panel.
import { createApi, everyStory, missing } from 'turbobook/server';

import { controlsOf } from './rows.ts';

export default createApi().get('/controls/:storyId', everyStory, async (c) => {
  const story = await c.var.turbobook.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const component = story.component && (await c.var.turbobook.component(story.component));
  const props = component?.props ?? [];
  // The props go along: the story page of the tab reports the story too, and what it says is newer.
  return c.json({ ...controlsOf(props, story.prepared), props });
});
