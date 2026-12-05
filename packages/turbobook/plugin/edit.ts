// A story's code can be edited on its page, in dev and in a static build alike. The page compiles
// the edited file itself, and there is nothing to bundle it with: what the file imports has to be
// there already. This module is that: `<story file>?turbobook-edit`, the file's own imports under
// the names the file gives them, its text, and where each of its stories stands in it.
//
// It is a module of the user's Vite like the story file is, with the story file's own address, so
// every import resolves as the file's own does and is the very module the story already runs with:
// the same React, the same preview file, the same component. It names nothing the file does not
// name itself, so a build keeps nothing alive for it. The page asks for it when a story is first
// edited (`src/preview/edit.ts`).
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { parseSync, transformWithOxc } from 'vite';

export const EDIT_QUERY = '?turbobook-edit';

/**
 * The module an edited story of this file is run with, as a browser imports it. A docs page has
 * none: a piece of its JSX is a story too, and has no code of its own to edit.
 */
export const editId = (file: string) =>
  file.endsWith('.mdx') ? undefined : `${file}${EDIT_QUERY}`;

const js = (value: unknown) => JSON.stringify(value);

/**
 * The source of that module. `jsx` is the package the file's JSX is compiled against, when its
 * renderer has one (`react`). It asks nobody but the file: a build makes it in a plugin of its own,
 * which has no index.
 */
export async function loadEdit(id: string, { root, jsx }: { root: string; jsx?: string }) {
  if (!id.endsWith(EDIT_QUERY)) return;
  const file = id.slice(0, -EDIT_QUERY.length);
  const source = await readFile(file, 'utf8');
  const hasJsx = /\.[jt]sx$/.test(file);

  // The imports that are left once the types are gone: a name that is only a type is no export of
  // its module, and a browser refuses to import it.
  const stripped = await transformWithOxc(source, file, { jsx: 'preserve' });
  const { staticImports } = parseSync(hasJsx ? `${file}.jsx` : `${file}.js`, stripped.code).module;

  const lines: string[] = [];
  /** By what the file calls a module: the names it takes from it, each as an expression of this module. */
  const scope = new Map<string, string[]>();
  let count = 0;
  for (const statement of staticImports) {
    const from = statement.moduleRequest.value;
    const names = scope.get(from) ?? [];
    scope.set(from, names);
    if (statement.entries.length === 0) lines.push(`import ${js(from)};`);
    for (const { importName } of statement.entries) {
      const local = `$${count++}`;
      if (importName.kind === 'NamespaceObject') {
        lines.push(`import * as ${local} from ${js(from)};`);
        names.push(`...${local}`);
      } else {
        const name = importName.kind === 'Default' ? 'default' : importName.name!;
        lines.push(`import { ${js(name)} as ${local} } from ${js(from)};`);
        names.push(`${js(name)}: ${local}`);
      }
    }
  }
  // What the page compiles JSX to is an import too, and the file does not write it.
  if (hasJsx && jsx) {
    lines.push(`import * as $jsx from ${js(`${jsx}/jsx-runtime`)};`);
    scope.set(`${jsx}/jsx-runtime`, ['...$jsx']);
  }

  // Where each exported name stands: the whole statement, as the index shows a story's code.
  const ranges: Record<string, [start: number, end: number]> = {};
  for (const statement of parseSync(file, source).program.body) {
    if (statement.type !== 'ExportNamedDeclaration') continue;
    if (statement.declaration?.type !== 'VariableDeclaration') continue;
    for (const { id } of statement.declaration.declarations)
      if (id.type === 'Identifier') ranges[id.name] = [statement.start, statement.end];
  }
  const importPath = `/${path.relative(root, file).split(path.sep).join('/')}`;

  return {
    code: `${lines.join('\n')}
export const file = ${js(importPath)};
export const source = ${js(source)};
export const ranges = ${js(ranges)};
export const jsx = ${js(hasJsx ? jsx : undefined) ?? 'undefined'};
// \`__esModule\`: what a compiled \`import x from\` reads as "this has a default export of its own".
export const imports = {
${[...scope].map(([from, names]) => `  ${js(from)}: { __esModule: true, ${names.join(', ')} },`).join('\n')}
};
`,
    moduleType: 'js' as const,
  };
}
