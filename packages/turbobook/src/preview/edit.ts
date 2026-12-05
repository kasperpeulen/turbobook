// A story whose render someone edited next to it. The manager compiled what was typed
// (`manager/components/compile.ts`), so what arrives here is JavaScript, and this page has no compiler.
// It is run with the names the story's own file has (`plugin/edit.ts`): nothing is bundled, in dev
// or in a static build. So an edit can use what the file has at its top, and nothing else.
import type { Story } from './csf.ts';

/** A JSX runtime as a renderer's package has it (`@turbobook/react/jsx-runtime`): a tag's children are among its props, and its key is apart. */
export type Runtime = {
  jsx(type: unknown, props: object, key?: unknown): unknown;
  jsxs(type: unknown, props: object, key?: unknown): unknown;
  Fragment: unknown;
};

/** What a story file says of itself (`__turbobookEdit`): every name it has at its top, and its renderer's JSX runtime when the project has one. */
export type Names = { names: Record<string, unknown>; jsx?: Runtime };

/**
 * What the JSX of typed code calls (`__turbobook`), made of the renderer's runtime. The compiler
 * writes a tag as one call with its children after its props and its key among them, which needs
 * no import; a runtime takes the children among the props and the key apart.
 */
export function jsxOf(runtime?: Runtime) {
  return {
    Fragment: runtime?.Fragment,
    jsx(type: unknown, props: { key?: unknown } | null, ...children: unknown[]) {
      if (!runtime)
        throw new Error('This project’s renderer has no JSX runtime, so JSX cannot be drawn here.');
      const { key, ...rest } = props ?? {};
      if (children.length === 0) return runtime.jsx(type, rest, key);
      return children.length === 1
        ? runtime.jsx(type, { ...rest, children: children[0] }, key)
        : runtime.jsxs(type, { ...rest, children }, key);
    },
  };
}

/**
 * `story`, drawn by the render that `compiled` is: one expression, whose names are the story
 * file's own and `__turbobook` for its JSX. The story is extended with it, as a story file itself
 * would write it (`Primary.extend({ render })`), so nothing else of the story is another: its
 * args, its decorators, its play function.
 */
export async function editedStory(
  story: Story,
  { names, jsx }: Names,
  compiled: string,
): Promise<Story> {
  const known = Object.keys(names);
  // The browser loads it as a module of its own, from memory: a function of the names, that gives the expression.
  const url = URL.createObjectURL(
    new Blob(
      [`export default function (__turbobook, ${known.join(', ')}) {\nreturn ${compiled}\n}`],
      { type: 'text/javascript' },
    ),
  );
  let render: unknown;
  try {
    const module = (await import(/* @vite-ignore */ url)) as {
      default: (jsx: object, ...values: unknown[]) => unknown;
    };
    render = module.default(jsxOf(jsx), ...known.map((name) => names[name]));
  } finally {
    URL.revokeObjectURL(url);
  }
  if (typeof render !== 'function') throw new Error('What was typed is not a render function.');
  // Every story is made by `define.ts`, which gives it `extend`.
  return (story as Story & { extend(input: { render: unknown }): Story }).extend({ render });
}
