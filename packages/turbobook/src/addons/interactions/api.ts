// Runs on the server. The test of a story as its last run there left it: the steps with how each
// ended, and what the run failed with. A page for a story's URL is made from this, so the list is
// in the first HTML, and a static build has it as a file.
import { reports, type ErrorInfo, type RenderFact, type TestFact } from 'turbobook/contracts';
import { createApi, describeRoute, everyStory, missing } from 'turbobook/server';

import { blocks, errorText, said, short } from '../../server/text.ts';

/** What the panel shows of an error. Not its stack: that names files as they are on this machine, and an answer is for anyone to read. */
const shown = ({ message, at }: ErrorInfo) => ({ message, at });

/** A step as a line: what was called, with what, how it ended. */
const stepLine = (step: TestFact['steps'][number], depth: number, own: boolean) => {
  const mark = step.status === 'passed' ? '✓' : step.status === 'failed' ? '✗' : '…';
  const args =
    step.name === 'step' ? short(step.args[0]) : step.args.map((arg) => short(arg, 40)).join(', ');
  const subject = step.subject === undefined ? '' : ` on ${short(step.subject, 40)}`;
  const error =
    own && step.status === 'failed' && step.error
      ? `\n\n${errorText(step.error)
          .split('\n')
          .map((line) => `${'  '.repeat(depth + 1)}${line}`)
          .join('\n')}\n`
      : '';
  return `${'  '.repeat(depth)}${mark} ${step.name}(${args})${subject}${error}`;
};

export default createApi().get(
  '/interactions/:storyId',
  everyStory,
  describeRoute({ summary: "A story's test: every step, and the one that failed" }),
  async (c) => {
    const story = await c.var.turbobook.story(c.req.param('storyId'));
    if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
    const test = story.reports[reports.test.kind]?.value as TestFact | undefined;
    const render = story.reports[reports.render.kind]?.value as RenderFact | undefined;
    c.set('text', () => {
      const depth = new Map<number, number>();
      // A group fails with the step in it that failed: the error is said once, at that step.
      const groups = new Set(
        (test?.steps ?? []).flatMap((step) =>
          step.status === 'failed' && step.parent !== undefined ? [step.parent] : [],
        ),
      );
      const lines = (test?.steps ?? []).map((step) => {
        const at = step.parent === undefined ? 0 : (depth.get(step.parent) ?? 0) + 1;
        depth.set(step.id, at);
        return stepLine(step, at, !groups.has(step.id));
      });
      return blocks(
        `# The test of \`${story.id}\`: ${test ? `${said(test.status)}, ${test.steps.length} steps` : render?.phase === 'failed' ? 'failed' : story.prepared && !story.prepared.tested ? 'it has none (no play function)' : 'not run'}`,
        lines.length > 0 && lines.join('\n'),
        render?.phase === 'failed' &&
          render.error &&
          `It failed with:\n\n${errorText(render.error)}`,
      );
    });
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
  },
);
