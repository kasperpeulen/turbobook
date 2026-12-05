// A story's code can be edited on its page, in dev and in a static build alike. The page compiles
// the edited file itself, and there is nothing to bundle it with: what the file imports has to be
// there already. Two things make that so, both made here:
//
// - A story file says what it imports: `__turbobookEdit`, a function that gives the file's own
//   imports by the names the file imports them from. It is added to the file's module, so it names
//   the very bindings the story runs with (the same React, the same preview file, the same
//   component) and adds no module to what a story page loads.
// - `<story file>?turbobook-edit` is the file's text, and where each of its stories stands in it.
//   A story page asks for it when the story is first edited.
//
// `src/preview/edit.ts` is the other half: what a story page does with the two.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { parseSync, type Plugin } from 'vite';

const EDIT_QUERY = '?turbobook-edit';

/**
 * The module that has a story file's text, as a browser imports it. A docs page has none: a piece
 * of its JSX is a story too, and has no code of its own to edit.
 */
export const editId = (file: string) =>
  file.endsWith('.mdx') ? undefined : `${file}${EDIT_QUERY}`;

const js = (value: unknown) => JSON.stringify(value);

/** The text of a story file, and where each exported name stands in it: the whole statement, as the index shows a story's code. */
export async function loadEdit(file: string, root: string) {
  const source = await readFile(file, 'utf8');
  const ranges: Record<string, [start: number, end: number]> = {};
  for (const statement of parseSync(file, source).program.body) {
    if (statement.type !== 'ExportNamedDeclaration') continue;
    if (statement.declaration?.type !== 'VariableDeclaration') continue;
    for (const { id } of statement.declaration.declarations)
      if (id.type === 'Identifier') ranges[id.name] = [statement.start, statement.end];
  }
  const importPath = `/${path.relative(root, file).split(path.sep).join('/')}`;
  return `export const file = ${js(importPath)};
export const source = ${js(source)};
export const ranges = ${js(ranges)};
`;
}

/**
 * What is added to a story file's module, given the module as it is once it is JavaScript: its
 * types are gone by then, so every import that is left is one a browser can make. `jsx` is the
 * package JSX is compiled against, for a file that can have JSX (the file may have none yet, and
 * an edit may add some), and `runtime` where this module finds that package's JSX runtime.
 */
export function editExport(code: string, jsx?: { name: string; runtime: string }) {
  const { staticImports, staticExports } = parseSync('story.js', code, { lang: 'js' }).module;
  const lines: string[] = [];
  /** By what the file calls a module: the names it takes from it, each as an expression of this module. */
  const scope = new Map<string, string[]>();
  const names = (from: string) => scope.getOrInsertComputed(from, () => []);
  for (const statement of staticImports) {
    const from = names(statement.moduleRequest.value);
    for (const { importName, localName } of statement.entries)
      from.push(
        importName.kind === 'NamespaceObject'
          ? `...${localName.value}`
          : `${js(importName.kind === 'Default' ? 'default' : importName.name)}: ${localName.value}`,
      );
  }
  // What the file hands on from another module has no name here, so it is given one.
  let count = 0;
  for (const { entries } of staticExports)
    for (const { moduleRequest, importName } of entries) {
      if (!moduleRequest) continue;
      const local = `__turbobookFrom${count++}`;
      const all = importName.kind === 'All' || importName.kind === 'AllButDefault';
      lines.push(
        all
          ? `import * as ${local} from ${js(moduleRequest.value)};`
          : `import { ${js(importName.name)} as ${local} } from ${js(moduleRequest.value)};`,
      );
      names(moduleRequest.value).push(all ? `...${local}` : `${js(importName.name)}: ${local}`);
    }
  if (jsx) {
    lines.push(`import * as __turbobookJsx from ${js(jsx.runtime)};`);
    names(`${jsx.name}/jsx-runtime`).push('...__turbobookJsx');
  }
  // A function: nothing of it runs until a story is edited. `__esModule` is what a compiled
  // `import x from` reads as "this has a default export of its own", and no name of the module.
  return `
${lines.join('\n')}
export const __turbobookEdit = () => {
  const module = (names) => Object.defineProperty(names, '__esModule', { value: true });
  return {
    jsx: ${js(jsx?.name) ?? 'undefined'},
    imports: {
${[...scope].map(([from, names]) => `      ${js(from)}: module({ ${names.join(', ')} }),`).join('\n')}
    },
  };
};
`;
}

/**
 * `isStoryFile`: a file of the project's stories that is not a docs page. `jsx`: the package the
 * project's renderer compiles JSX against, when it has one (`@turbobook/react`).
 */
export function editPlugin({
  root,
  isStoryFile,
  jsx,
}: {
  root: () => string;
  isStoryFile: (file: string) => boolean;
  jsx: () => Promise<string | undefined>;
}): Plugin {
  return {
    name: 'turbobook:edit',
    // After the plugins that make the module JavaScript, whatever it was written in, and before
    // Vite gives every import its address: the names are still the ones the file wrote.
    enforce: 'post',

    load(id) {
      if (id.endsWith(EDIT_QUERY)) return loadEdit(id.slice(0, -EDIT_QUERY.length), root());
    },

    async transform(code, id) {
      // The file itself, and under Vitest its code without its tests (`?story`).
      const [file, query] = id.split('?');
      if ((query !== undefined && query !== 'story') || !isStoryFile(file)) return;
      const name = /\.[jt]sx$/.test(file) ? await jsx() : undefined;
      // Found from the project, which has the renderer: a story file of another package, shown
      // here, need not. A renderer without a JSX runtime: a story of it is edited without JSX.
      const runtime =
        name && (await this.resolve(`${name}/jsx-runtime`, path.join(root(), 'package.json')));
      return {
        code: code + editExport(code, name && runtime ? { name, runtime: runtime.id } : undefined),
        map: null,
      };
    },
  };
}
