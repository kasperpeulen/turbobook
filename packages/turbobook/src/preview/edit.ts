// A story whose code someone edited on its page. The page compiles the file itself, with the edit
// in the story's place, and runs it with the modules the file already imports
// (`plugin/edit.ts`): nothing is bundled, in dev or in a static build. So an edit can use what the
// file imports, and nothing else.
//
// The compiler is Sucrase, as in react-live and Vue's playground: it takes the types out, turns JSX
// into calls and every `import` into a `require`, which here is a lookup in the file's imports.
// This module is asked for when a story is first edited, so no other page pays for it.
import { transform } from 'sucrase';

import type { Story } from './csf.ts';

/** `<story file>?turbobook-edit`: see `plugin/edit.ts`. */
export type Editable = {
  file: string;
  source: string;
  /** Where each story of the file stands in `source`, by the name it is exported under. */
  ranges: Record<string, [start: number, end: number]>;
  /** The package JSX is compiled against, when the file has JSX and its renderer says one. */
  jsx?: string;
  /** What the file imports, by the name it imports it from. */
  imports: Record<string, object>;
};

/** The story `exportName` of a file, with `code` where the story stands in it. */
export async function editedStory(
  editable: Editable,
  exportName: string,
  code: string,
): Promise<Story> {
  const range = editable.ranges[exportName];
  if (!range) throw new Error(`${editable.file} has no story "${exportName}" that can be edited.`);
  const hasJsx = /\.[jt]sx$/.test(editable.file);
  if (hasJsx && !editable.jsx)
    throw new Error(`${editable.file} has JSX, and this project's renderer compiles none here.`);
  const { code: compiled } = transform(
    editable.source.slice(0, range[0]) + code + editable.source.slice(range[1]),
    {
      transforms: ['typescript', ...(hasJsx ? (['jsx'] as const) : []), 'imports'],
      jsxRuntime: 'automatic',
      jsxImportSource: editable.jsx,
      production: true,
      filePath: editable.file,
    },
  );
  const exports: Record<string, unknown> = {};
  const require = (from: string) => {
    if (!Object.hasOwn(editable.imports, from))
      throw new Error(
        `"${from}" is not imported by ${editable.file} as it was built, so this page cannot load it. An edit can use what the file already imports.`,
      );
    return editable.imports[from];
  };
  // The compiled file is a CommonJS module: a function of `require` and `exports`. The browser
  // loads it as a module of its own, from memory.
  const url = URL.createObjectURL(
    new Blob([`export default function (require, exports) {${compiled}\n}`], {
      type: 'text/javascript',
    }),
  );
  try {
    const module = (await import(/* @vite-ignore */ url)) as {
      default: (require: (from: string) => object, exports: object) => void;
    };
    module.default(require, exports);
  } finally {
    URL.revokeObjectURL(url);
  }
  const story = exports[exportName] as Story | undefined;
  if (typeof story?.run !== 'function')
    throw new Error(`The code no longer exports a story named "${exportName}".`);
  return story;
}
