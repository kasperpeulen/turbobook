import {
  api,
  read,
  StoryEditor,
  useParams,
  useSuspenseQuery,
  type LoaderArgs,
} from 'turbobook/manager';

import type server from './api.ts';
import { StoryControls } from './story.tsx';

/** The rows of a story, as the server worked them out. The loader and the panel ask for them with these words. */
const controls = (storyId: string) =>
  read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.query(controls(params.storyId));

/**
 * The Controls panel, of the story that is open: what its file says of it, how it is drawn, which
 * is an editor the story follows, and its controls. In that order: reading comes before changing,
 * and the code says what the controls change. What is done to the story as a whole is in the
 * table's corner: copy its code, and put the story back as its file has it, code and args.
 */
export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  return (
    <>
      {data.description && (
        // What Markdown stands for, made on the server from the comment above the story.
        <div
          className="turbobook-prose border-border border-b px-4 py-3 text-[13px] [&>:first-child]:mt-0 [&>:last-child]:mb-0"
          data-testid="story-description"
          dangerouslySetInnerHTML={{ __html: data.description }}
        />
      )}
      {data.code && (
        <StoryEditor
          key={`code:${storyId}`}
          storyId={storyId}
          name={data.name}
          code={data.code}
          className="border-border border-b"
        />
      )}
      {/* Another story starts with every section open again. */}
      <StoryControls key={storyId} storyId={storyId} data={data} code={data.code} />
    </>
  );
}
