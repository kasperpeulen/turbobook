// Runs on the server. What the accessibility check found in a story, in its last run there. A page
// for a story's URL is made from this, so the findings are in the first HTML, and a static build
// has them as a file.
import { createApi, everyStory, missing } from 'turbobook/server';

import { a11yResult, type A11yResult } from './report.ts';

export default createApi().get('/a11y/:storyId', everyStory, async (c) => {
  const story = await c.var.turbobook.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  /** `null`: the story is not checked, or no run of this revision has been checked yet. */
  return c.json({
    result: (story.reports[a11yResult.kind]?.value as A11yResult | undefined) ?? null,
  });
});
