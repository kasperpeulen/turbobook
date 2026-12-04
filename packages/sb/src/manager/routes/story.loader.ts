import { data } from 'react-router';

import type { LoaderArgs } from '../../shared/server-api.ts';

export async function loader({ params, context }: LoaderArgs) {
  const [story, project] = await Promise.all([context.story(params.storyId!), context.project()]);
  if (!story) throw data(`There is no story "${params.storyId}".`, { status: 404 });
  const { id, title, name, importPath, exportName, prepared } = story;
  // `tools` is the toolbar as the preview file declares it. Nothing shows it yet.
  return { story: { id, title, name, importPath, exportName, layout: prepared?.parameters.layout as string | undefined }, tools: project.tools };
}

export type StoryData = Awaited<ReturnType<typeof loader>>;
