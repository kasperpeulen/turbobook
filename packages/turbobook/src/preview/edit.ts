// A story whose render someone edited next to it. The manager compiled what was typed
// (`manager/components/compile.ts`), so what arrives here is JavaScript, and this page has no compiler.
// It is run with the names the story's own file has (`plugin/edit.ts`): nothing is bundled, in dev
// or in a static build. So an edit can use what the file has at its top, and nothing else.
import type { Story } from './csf.ts';

/** What a story file says of itself (`__turbobookEdit`): every name it has at its top, and its renderer's JSX runtime when the project has one. */
export type Names = { names: Record<string, unknown>; jsx?: object };

/**
 * `story`, drawn by the render that `compiled` is: a CommonJS module whose default export is a
 * render function. The story is extended with it, as a story file itself would write it
 * (`Primary.extend({ render })`), so nothing else of the story is another: its args, its
 * decorators, its play function.
 */
export async function editedStory(
  story: Story,
  { names, jsx }: Names,
  compiled: string,
): Promise<Story> {
  const exports: { default?: unknown } = {};
  // The one module the compiled render asks for: what its JSX is compiled to.
  const require = () => {
    if (!jsx)
      throw new Error('This project’s renderer has no JSX runtime, so JSX cannot be drawn here.');
    return jsx;
  };
  const known = Object.keys(names);
  // The browser loads it as a module of its own, from memory: a function of the file's names.
  const url = URL.createObjectURL(
    new Blob([`export default function (require, exports, ${known.join(', ')}) {${compiled}\n}`], {
      type: 'text/javascript',
    }),
  );
  try {
    const module = (await import(/* @vite-ignore */ url)) as {
      default: (require: () => object, exports: object, ...values: unknown[]) => void;
    };
    module.default(require, exports, ...known.map((name) => names[name]));
  } finally {
    URL.revokeObjectURL(url);
  }
  if (typeof exports.default !== 'function')
    throw new Error('What was typed is not a render function.');
  // Every story is made by `define.ts`, which gives it `extend`.
  return (story as Story & { extend(input: { render: unknown }): Story }).extend({
    render: exports.default,
  });
}
