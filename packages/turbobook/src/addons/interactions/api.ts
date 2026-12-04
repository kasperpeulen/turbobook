// Runs on the server. The test of a story as its last run there left it: the steps with how each
// ended, and what the run failed with. A page for a story's URL is made from this, so the list is
// in the first HTML, and a static build has it as a file.
import { reports, type ErrorInfo, type RenderFact, type TestFact } from 'turbobook/contracts';
import { createApi, everyStory, missing } from 'turbobook/server';

/** What the panel shows of an error. Not its stack: that names files as they are on this machine, and an answer is for anyone to read. */
const shown = ({ message, at }: ErrorInfo) => ({ message, at });

export default createApi().get('/interactions/:storyId', everyStory, async (c) => {
  const story = await c.var.turbobook.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const test = story.reports[reports.test.kind]?.value as TestFact | undefined;
  const render = story.reports[reports.render.kind]?.value as RenderFact | undefined;
  return c.json({
    /** `null`: the story has no test, or no run of this revision has finished one yet. */
    test: test
      ? {
          ...test,
          steps: test.steps.map((step) =>
            step.status === 'failed' && step.error ? { ...step, error: shown(step.error) } : step,
          ),
        }
      : null,
    /** What the run failed with. The step that threw it says the same; a play function can also throw outside any step. */
    error: render?.phase === 'failed' && render.error ? shown(render.error) : null,
  });
});
