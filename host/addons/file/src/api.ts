// Runs in Node: where a story comes from, read from the index, and what its preview entry reported
// in the server's last run of the story.
import { reports, type RenderFact } from 'turbobook/contracts';
import { createApi, describeRoute, everyStory, missing } from 'turbobook/server';

import { fileElements } from './report.ts';

// With a summary it is a tool: in the catalog, on the command line, and named on every story's text.
export default createApi().get(
  '/file/:storyId',
  everyStory,
  describeRoute({ summary: 'Where a story comes from: its file and its export' }),
  async (c) => {
    const story = await c.var.turbobook.story(c.req.param('storyId'));
    if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
    const elements = story.reports[fileElements.kind]?.value as { count: number } | undefined;
    return c.json({
      path: story.importPath,
      rows: [
        ['Story file', story.importPath],
        ['Export', story.exportName],
        ...(story.component ? [['Component', story.component.name]] : []),
        // A run that went to its end and has no count ran without this addon's preview entry: the
        // panel says so where the count would be. A run that failed before it is not taken for that.
        ...(elements
          ? [['Elements', String(elements.count)]]
          : (story.reports[reports.render.kind]?.value as RenderFact | undefined)?.phase ===
              'played'
            ? [
                [
                  'Elements',
                  "Not counted: this story's preview file does not list file() in its addons",
                ],
              ]
            : []),
      ],
    });
  },
);
