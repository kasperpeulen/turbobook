// A story's code can be edited on its page, in dev and in a static build alike. The page compiles
// the edited file itself, and there is nothing to bundle it with: what the file imports has to be
// there already. Two things make that so, both made here:
//
// - A story file says what it imports: `__turbobookEdit`, a function that gives the file's own
//   imports by the names the file imports them from. It is added to the file's module, so it names
//   the very bindings the story runs with (the same React, the same preview file, the same
//   component), and a story page that nobody edits loads nothing more for it.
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
  // As the project names the file, for what the page says of it.
  return `export const file = ${js(path.relative(root, file).split(path.sep).join('/'))};
export const source = ${js(source)};
export const ranges = ${js(ranges)};
`;
}

/** Any node of the tree, as the walk below reads it. */
type Node = { type: string; [key: string]: unknown };

/**
 * The names a module reads off a namespace it imported (`icons.Plus`), or nothing when it also
 * uses the namespace as a value. Asking for those names alone leaves a build free to drop the rest
 * of that module, as it was; a namespace that is used whole is kept whole already.
 */
function membersOf(program: unknown, local: string): string[] | undefined {
  const members = new Set<string>();
  let whole = false;
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (typeof value !== 'object' || value === null || typeof (value as Node).type !== 'string')
      return;
    const node = value as Node;
    if (node.type === 'ImportDeclaration') return;
    if (node.type === 'Identifier' && node.name === local) return void (whole = true);
    const { object, property } = node as { object?: Node; property?: Node };
    if (
      node.type === 'MemberExpression' &&
      !node.computed &&
      object?.type === 'Identifier' &&
      object.name === local &&
      property?.type === 'Identifier'
    )
      return void members.add(property.name as string);
    Object.values(node).forEach(visit);
  };
  visit(program);
  return whole ? undefined : [...members];
}

/**
 * What is added to a story file's module, given the module as it is once it is JavaScript: its
 * types are gone by then, so every import that is left is one a browser can make. `jsx` is the
 * package JSX is compiled against, for a file that can have JSX (the file may have none yet, and
 * an edit may add some), and `runtime` where this module finds that package's JSX runtime.
 */
export function editExport(code: string, jsx?: { name: string; runtime: string }) {
  const { program, module } = parseSync('story.js', code, { lang: 'js' });
  const lines: string[] = [];
  /** By what the file calls a module: the names it takes from it, each as an expression of this module. */
  const scope = new Map<string, string[]>();
  const names = (from: string) => scope.getOrInsertComputed(from, () => []);
  for (const statement of module.staticImports) {
    const from = names(statement.moduleRequest.value);
    for (const { importName, localName } of statement.entries) {
      const local = localName.value;
      if (importName.kind !== 'NamespaceObject')
        from.push(`${js(importName.kind === 'Default' ? 'default' : importName.name)}: ${local}`);
      else
        from.push(
          ...(membersOf(program, local)?.map((name) => `${js(name)}: ${local}[${js(name)}]`) ?? [
            `...${local}`,
          ]),
        );
    }
  }
  // What the file hands on from another module has no name here, so it is given one.
  let count = 0;
  for (const { entries } of module.staticExports)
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
  // The JSX runtime is asked for when a story is edited, and is the module the page already has.
  if (jsx) names(`${jsx.name}/jsx-runtime`).push(`...(await import(${js(jsx.runtime)}))`);
  // A function: nothing of it runs, and nothing is loaded for it, until a story is edited.
  // `__esModule` is what a compiled `import x from` reads as "this has a default export of its
  // own", and no name of the module.
  return `
${lines.join('\n')}
export const __turbobookEdit = async () => {
  const __turbobookNames = (names) => Object.defineProperty(names, '__esModule', { value: true });
  return {
    jsx: ${js(jsx?.name) ?? 'undefined'},
    imports: {
${[...scope].map(([from, names]) => `      ${js(from)}: __turbobookNames({ ${names.join(', ')} }),`).join('\n')}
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

    load: {
      filter: { id: /\?turbobook-edit$/ },
      handler: (id) => loadEdit(id.slice(0, -EDIT_QUERY.length), root()),
    },

    transform: {
      // A script, by itself or, under Vitest, as its code without its tests (`?story`).
      filter: { id: /\.[cm]?[jt]sx?(\?story)?$/ },
      async handler(code, id) {
        const [file] = id.split('?');
        if (!isStoryFile(file)) return;
        const name = /\.[jt]sx$/.test(file) ? await jsx() : undefined;
        // Found from the project, which has the renderer: a story file of another package, shown
        // here, need not. A renderer without a JSX runtime: a story of it is edited without JSX.
        const runtime =
          name && (await this.resolve(`${name}/jsx-runtime`, path.join(root(), 'package.json')));
        return {
          code:
            code + editExport(code, name && runtime ? { name, runtime: runtime.id } : undefined),
          map: null,
        };
      },
    },
  };
}
