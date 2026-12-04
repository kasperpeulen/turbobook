// Runs on the server: where a story comes from, read from the index.
import { createApi, everyStory, missing } from 'turbobook/server';

export default createApi().get('/file/:storyId', everyStory, async (c) => {
  const story = (await c.var.turbobook.index()).entries.get(c.req.param('storyId'));
  if (story?.type !== 'story') return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  return c.json({
    path: story.importPath,
    rows: [
      ['Story file', story.importPath],
      ['Export', story.exportName],
      ...(story.component ? [['Component', story.component.name]] : []),
    ],
  });
});
