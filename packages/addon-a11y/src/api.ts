// Runs on the server. What the accessibility check found in a story, in its last run there. A page
// for a story's URL is made from this, so the findings are in the first HTML, and a static build
// has them as a file.
import { createApi, describeRoute, everyStory, missing } from 'turbobook/server';

import { a11yResult, type A11yResult } from './report.ts';

const rule = ({ id, impact, help, total, nodes }: A11yResult['violations'][number]) =>
  `- ${id}${impact ? ` (${impact})` : ''}: ${help}. ${total} ${total === 1 ? 'element' : 'elements'}: ${nodes
    .slice(0, 3)
    .map((node) => `\`${node.target.join(' ')}\``)
    .join(', ')}${total > 3 ? ', …' : ''}`;

export default createApi().get(
  '/a11y/:storyId',
  everyStory,
  describeRoute({ summary: 'What the accessibility check found in a story' }),
  async (c) => {
    const story = await c.var.turbobook.story(c.req.param('storyId'));
    if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
    const result = story.reports[a11yResult.kind]?.value as A11yResult | undefined;
    c.set('text', () =>
      !result
        ? `# Accessibility of \`${story.id}\`: not checked in a run of its source as it is now.`
        : [
            `# Accessibility of \`${story.id}\`: ${result.violations.length} ${result.violations.length === 1 ? 'rule fails' : 'rules fail'}${result.error ? `. The check failed: ${result.error.message}` : ''}`,
            result.violations.map(rule).join('\n'),
            result.incomplete.length > 0 &&
              `Could not decide: ${result.incomplete.map((rule) => rule.id).join(', ')}`,
            `${result.passes.length} rules pass.`,
          ]
            .filter(Boolean)
            .join('\n\n'),
    );
    /** `null`: the story is not checked, or no run of this revision has been checked yet. */
    return c.json({ result: result ?? null });
  },
);
