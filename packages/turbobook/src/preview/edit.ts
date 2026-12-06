// A story whose render someone edited next to it. The manager compiled what was typed
// (`manager/components/compile.ts`), so what arrives here is JavaScript, and this page has no compiler.
// It is run with the names the story's own file has (`plugin/edit.ts`): nothing is bundled, in dev
// or in a static build. So an edit can use what the file has at its top, and nothing else.
import type { Story } from './csf.ts';
import type { Story as Defined } from './define.ts';

/**
 * `story`, drawn by the render that `compiled` is: one expression, whose names are the story
 * file's own (`names`, its `__turbobookEdit`) and `__turbobook` for its JSX, which is the story's
 * renderer's. It is made a function of those names, and called with what they are. The story is
 * extended with the render, as a story file itself would write it (`Primary.extend({ render })`),
 * so nothing else of the story is another: its args, its decorators, its play function.
 */
export function editedStory(story: Story, names: Record<string, unknown>, compiled: string): Story {
  // Every story is made by `define.ts`, which gives it `extend` and its renderer's JSX.
  const { jsx, extend } = story as Defined;
  const known = Object.keys(names);
  const render: unknown = new Function(
    '__turbobook',
    ...known,
    `'use strict';\nreturn ${compiled}`,
  )(jsx, ...known.map((name) => names[name]));
  if (typeof render !== 'function') throw new Error('What was typed is not a render function.');
  return extend({ render: render as () => unknown });
}
