// How a story is drawn can be edited next to it, in dev and in a static build alike. The manager
// compiles what was typed, and the story page runs it, with nothing to bundle it with: what the
// render names has to be on the page already. This makes that so: a story file says what its names
// are. `__turbobookEdit` is added to the file's module, a function that gives every name the file
// has at its top, by that name: what it imports, and what it declares itself. They are the very
// bindings the story runs with, so an edited story has the same React, the same preview file and
// the same component, and a story page that nobody edits loads nothing more.
//
// `src/preview/edit.ts` is the other half: what a story page does with it.
import path from 'node:path';

import { parseSync, type Plugin } from 'vite';

const js = (value: unknown) => JSON.stringify(value);

/** Any node of the tree, as the walks below read it. */
type Node = { type: string; [key: string]: unknown };
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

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
    if (!isNode(value) || value.type === 'ImportDeclaration') return;
    if (value.type === 'Identifier' && value.name === local) return void (whole = true);
    const { object, property } = value as { object?: Node; property?: Node };
    if (
      value.type === 'MemberExpression' &&
      !value.computed &&
      object?.type === 'Identifier' &&
      object.name === local &&
      property?.type === 'Identifier'
    )
      return void members.add(property.name as string);
    Object.values(value).forEach(visit);
  };
  visit(program);
  return whole ? undefined : [...members];
}

/** The names a declaration gives: `a` of `const a = 1`, `a` and `b` of `const { a, c: [b] } = x`. */
function declared(pattern: unknown, names: string[] = []): string[] {
  if (!isNode(pattern)) return names;
  if (pattern.type === 'Identifier') names.push(pattern.name as string);
  else if (pattern.type === 'ObjectPattern')
    for (const property of pattern.properties as Node[])
      declared(property.type === 'RestElement' ? property.argument : property.value, names);
  else if (pattern.type === 'ArrayPattern')
    for (const element of pattern.elements as unknown[]) declared(element, names);
  else if (pattern.type === 'AssignmentPattern') declared(pattern.left, names);
  else if (pattern.type === 'RestElement') declared(pattern.argument, names);
  return names;
}

/**
 * What is added to a story file's module, given the module as it is once it is JavaScript: its
 * types are gone by then, so every name that is left is one that has a value. `jsx` is where the
 * module finds the JSX runtime of the project's renderer: the file may have no JSX, and what is
 * typed next to a story may have some.
 */
export function editExport(code: string, jsx?: string) {
  const { program } = parseSync('story.js', code, { lang: 'js' });
  /** Every name at the top of the module, as an entry of an object: `"Button": Button`. */
  const names: string[] = [];
  for (const statement of program.body as unknown as Node[]) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
        ? (statement.declaration as Node | null)
        : statement;
    if (statement.type === 'ImportDeclaration')
      for (const specifier of statement.specifiers as Node[]) {
        const local = (specifier.local as Node).name as string;
        const members =
          specifier.type === 'ImportNamespaceSpecifier' ? membersOf(program, local) : undefined;
        names.push(
          members
            ? `${js(local)}: { ${members.map((name) => `${js(name)}: ${local}[${js(name)}]`).join(', ')} }`
            : `${js(local)}: ${local}`,
        );
      }
    else if (declaration?.type === 'VariableDeclaration')
      for (const { id } of declaration.declarations as Node[])
        names.push(...declared(id).map((name) => `${js(name)}: ${name}`));
    else if (
      (declaration?.type === 'FunctionDeclaration' || declaration?.type === 'ClassDeclaration') &&
      declaration.id
    )
      names.push(
        `${js((declaration.id as Node).name)}: ${(declaration.id as Node).name as string}`,
      );
  }
  // A function: nothing of it runs, and nothing is loaded for it, until a story is edited.
  return `
export const __turbobookEdit = async () => ({
  names: { ${names.join(', ')} },
  jsx: ${jsx ? `await import(${js(jsx)})` : 'undefined'},
});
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
    // After the plugins that make the module JavaScript, whatever it was written in.
    enforce: 'post',

    transform: {
      // A script, by itself or, under Vitest, as its code without its tests (`?story`).
      filter: { id: /\.[cm]?[jt]sx?(\?story)?$/ },
      async handler(code, id) {
        const [file] = id.split('?');
        if (!isStoryFile(file)) return;
        const name = await jsx();
        // Found from the project, which has the renderer: a story file of another package, shown
        // here, need not. A renderer without a JSX runtime: a story of it is edited without JSX.
        const runtime = name
          ? await this.resolve(`${name}/jsx-runtime`, path.join(root(), 'package.json'))
          : null;
        return { code: code + editExport(code, runtime?.id), map: null };
      },
    },
  };
}
