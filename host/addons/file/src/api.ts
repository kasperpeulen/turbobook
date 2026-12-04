// Runs in Node: where a story comes from, read from the index, and what its preview entry reported
// in the server's last run of the story.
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
        // A story that ran and has no count ran without this addon's preview entry: the panel says so where the count would be.
        ...(elements
          ? [['Elements', String(elements.count)]]
          : story.prepared
            ? [['Elements', 'Not counted: the preview file does not list file() in its addons']]
            : []),
      ],
    });
  },
);
