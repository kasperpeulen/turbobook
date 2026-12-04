// How tall each story is, at the width a docs page shows it. A page cannot know the height of a
// frame's content before that content has rendered, so the height is measured once by a browser,
// kept here, and from then on the server puts it in the page: the frame is right when first shown.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The width of a story frame in a docs article at full width: 1000px, minus padding and border. */
export const DOCS_FRAME_WIDTH = 958;

export function createHeights(root: string) {
  const file = path.join(root, 'node_modules/.cache/storybook/heights.json');
  let heights: Record<string, number> = {};
  try {
    heights = JSON.parse(readFileSync(file, 'utf8'));
  } catch {}
  let pending: NodeJS.Timeout | undefined;
  const save = () => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(heights));
  };
  return {
    get: (storyId: string): number | undefined => heights[storyId],
    set(storyId: string, height: number) {
      if (heights[storyId] === height) return;
      heights[storyId] = height;
      clearTimeout(pending);
      pending = setTimeout(save, 200);
    },
    setAll(measured: Record<string, number>) {
      Object.assign(heights, measured);
      save();
    },
  };
}
export type Heights = ReturnType<typeof createHeights>;
