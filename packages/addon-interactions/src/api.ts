// Runs on the server. The test of a story as its last run there left it: the steps with how each
// ended, and what the run failed with. A page for a story's URL is made from this, so the list is
// in the first HTML, and a static build has it as a file.
import { reports, type RenderFact, type TestFact } from 'sb/contracts';
import { createApi, everyStory, missing } from 'sb/server';

export default createApi().get('/interactions/:storyId', everyStory, async (c) => {
  const story = await c.var.sb.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const test = story.reports[reports.test.kind]?.value as TestFact | undefined;
  const render = story.reports[reports.render.kind]?.value as RenderFact | undefined;
  return c.json({
    /** `null`: the story has no test, or no run of this revision has finished one yet. */
    test: test ?? null,
    /** What the run failed with. The step that threw it says the same; a play function can also throw outside any step. */
    error: (render?.phase === 'failed' && render.error) || null,
  });
});
