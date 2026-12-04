// Runs in Node: where a story comes from, read from the index, and what its preview entry reported
// in the server's last run of the story.
import { createApi, everyStory, missing } from 'turbobook/server';

import { fileElements } from './report.ts';

export default createApi().get('/file/:storyId', everyStory, async (c) => {
  const story = await c.var.turbobook.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const elements = story.reports[fileElements.kind]?.value as { count: number } | undefined;
  return c.json({
    path: story.importPath,
    rows: [
      ['Story file', story.importPath],
      ['Export', story.exportName],
      ...(story.component ? [['Component', story.component.name]] : []),
      ...(elements ? [['Elements', String(elements.count)]] : []),
    ],
  });
});
