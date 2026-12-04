// Runs on the server: where this story comes from, read from the index.
import { data, type LoaderArgs } from 'sb/manager';

export async function loader({ params, context }: LoaderArgs) {
  const story = (await context.index()).entries.get(params.storyId!);
  if (story?.type !== 'story') throw data(`There is no story "${params.storyId}".`, { status: 404 });
  return {
    path: story.importPath,
    rows: [
      ['Story file', story.importPath],
      ['Export', story.exportName],
      ...(story.component ? [['Component', story.component.name]] : []),
    ],
  };
}

export type FileData = Awaited<ReturnType<typeof loader>>;
