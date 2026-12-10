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
  // The rows are for whoever reads this answer. The panel works them out itself from the props and
  // the story's composition, which go along: a frame of the tab reports the composition too (`useFact`).
  return c.json({ ...controlsOf(props, story.prepared), props, prepared: story.prepared });
});
