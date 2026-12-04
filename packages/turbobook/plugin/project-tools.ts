// The project's own tools: CSF's `globalTypes` and `initialGlobals` in its preview file. The server
// needs them for the first HTML of every page, and a page never waits for a story to run, so they
// are read from the file's text, as the index reads story files: the file is parsed, not run. What
// is not a literal there cannot be read, and is said with its line, on the page and in the terminal.
import path from 'node:path';

import { parseSync } from 'vite';

import type {
  Json,
  ProjectTools,
  SourceProblem,
  Tool,
  ToolbarParameters,
} from '../src/shared/contracts.ts';

/** A value as the title of a toolbar item: text as it is, anything else as JSON. */
const said = (value: Json) => (typeof value === 'string' ? value : JSON.stringify(value));

export type Node = { type: string; start: number; end: number; [key: string]: any };

/** What a literal is worth, or `undefined` and a problem where it is not one. */
export function literal(node: Node, problem: (node: Node, what: string) => void): Json | undefined {
  switch (node.type) {
    case 'Literal':
      if (node.value === null || ['string', 'number', 'boolean'].includes(typeof node.value))
        return node.value;
      break;
    case 'TemplateLiteral':
      if (node.expressions.length === 0) return node.quasis[0].value.cooked;
      break;
    case 'UnaryExpression':
      if (
        node.operator === '-' &&
        node.argument.type === 'Literal' &&
        typeof node.argument.value === 'number'
      )
        return -node.argument.value;
      break;
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'ParenthesizedExpression':
      return literal(node.expression, problem);
    case 'ArrayExpression': {
      const items = node.elements.map((element: Node | null) =>
        element && element.type !== 'SpreadElement'
          ? literal(element, problem)
          : problem(element ?? node, 'a spread or a hole'),
      );
      return items.includes(undefined) ? undefined : items;
    }
    case 'ObjectExpression': {
      const entries: [string, Json][] = [];
      for (const property of node.properties) {
        const key =
          property.type === 'Property' && !property.computed
            ? property.key.type === 'Identifier'
              ? property.key.name
              : property.key.value
            : undefined;
        if (typeof key !== 'string')
          return (problem(property, 'a spread or a computed key'), undefined);
        const value = literal(property.value, problem);
        if (value === undefined) return undefined;
        entries.push([key, value]);
      }
      return Object.fromEntries(entries);
    }
  }
  problem(node, 'not a literal');
  return undefined;
}

/** The object given to `definePreview(…)`: the call the file's default export is, or holds. */
function previewObject(program: Node): Node | undefined {
  const found: Node[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const n = node as Node;
    if (
      n.type === 'CallExpression' &&
      n.callee.type === 'Identifier' &&
      n.callee.name === 'definePreview' &&
      n.arguments[0]?.type === 'ObjectExpression'
    )
      found.push(n.arguments[0]);
    for (const value of Object.values(n)) if (value && typeof value === 'object') walk(value);
  };
  walk(program);
  return found[0];
}

type Item = { value: Json; title?: string; icon?: Tool['icon'] };

/** A property of an object literal: `key` and `'key'`, not `[key]`. */
export const propertyOf = (object: Node | undefined, key: string): Node | undefined =>
  object?.type === 'ObjectExpression'
    ? object.properties.find(
        (p: Node) => p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === key,
      )?.value
    : undefined;

/**
 * The globals a meta or a story sets itself (`globals: { theme: 'dark' }`), from the text: a tool
 * for one of them shows that value and is locked, in the first HTML. Each is written as a literal;
 * one that is not is a problem, said where the tools are.
 */
export function readGlobals(
  object: Node | undefined,
  problem: (node: Node, what: string) => void,
): { read: Record<string, Json>; unread: string[] | 'all' } | undefined {
  const node = propertyOf(object, 'globals');
  if (!node) return undefined;
  // What cannot be read is not known: its tool is not locked on a value from elsewhere.
  if (node.type !== 'ObjectExpression')
    return (problem(node, 'not a literal'), { read: {}, unread: 'all' });
  const read: Record<string, Json> = {};
  const unread: string[] = [];
  for (const entry of node.properties as Node[]) {
    const key =
      entry.type === 'Property' && !entry.computed
        ? (entry.key.name ?? entry.key.value)
        : undefined;
    if (typeof key !== 'string')
      return (problem(entry, 'a spread or a computed key'), { read, unread: 'all' });
    const value = literal(entry.value, problem);
    if (value !== undefined) read[key] = value;
    else unread.push(key);
  }
  return { read, unread };
}

/**
 * The parameters the toolbar draws from, `parameters.backgrounds` and `parameters.viewport` of an
 * object written as a literal: a preview file's, a meta's, a story's. They are read from the text,
 * as the rest of the toolbar is, so its menus are in the first HTML. One that is not a literal is a
 * problem, said where the tool is; parameters that are not an object literal are someone else's.
 */
export function readToolbarParameters(
  object: Node | undefined,
  problem: (node: Node, what: string) => void,
): ToolbarParameters | undefined {
  const parameters = propertyOf(object, 'parameters');
  const read: Record<string, Json> = {};
  for (const key of ['backgrounds', 'viewport']) {
    const node = propertyOf(parameters, key);
    const value = node && literal(node, problem);
    if (value !== undefined) read[key] = value;
  }
  return Object.keys(read).length > 0 ? (read as ToolbarParameters) : undefined;
}

/**
 * The tools of a preview file, from its text, and where its globals start. `file` is where the text
 * is from, for the problems. Every global type with a `toolbar` is a tool that a story reads.
 */
export function readProjectTools(file: string, code: string, root: string): ProjectTools {
  const problems: SourceProblem[] = [];
  const lineOf = (offset: number) => code.slice(0, offset).split('\n').length;
  const name = path.relative(root, file);
  const problem = (node: Node, what: string) =>
    void problems.push({ file: name, line: lineOf(node.start), message: `this is ${what}` });
  const { program, errors } = parseSync(file, code, {
    lang: path.extname(file).slice(1) as 'ts' | 'tsx' | 'js' | 'jsx',
  });
  if (errors.length > 0)
    return {
      tools: [],
      initialGlobals: {},
      problems: [{ file: name, line: 1, message: `it does not parse: ${errors[0].message}` }],
    };
  const preview = previewObject(program as unknown as Node);
  if (!preview) return { tools: [], initialGlobals: {}, problems: [] };
  const parameters = readToolbarParameters(preview, problem);
  const property = (key: string) =>
    preview.properties.find(
      (p: Node) => p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === key,
    )?.value as Node | undefined;

  // One value that cannot be read leaves the others theirs, here and in the global types.
  const initialGlobals: Record<string, Json> = {};
  const initialNode = property('initialGlobals');
  if (initialNode?.type === 'ObjectExpression') {
    for (const entry of initialNode.properties as Node[]) {
      const key =
        entry.type === 'Property' && !entry.computed
          ? (entry.key.name ?? entry.key.value)
          : undefined;
      if (typeof key !== 'string') {
        problem(entry, 'a spread or a computed key');
        continue;
      }
      const value = literal(entry.value, problem);
      if (value !== undefined) initialGlobals[key] = value;
    }
  } else if (initialNode) problem(initialNode, 'not a literal');
  const typesNode = property('globalTypes');
  if (!typesNode) return { tools: [], initialGlobals, problems, ...(parameters && { parameters }) };
  if (typesNode.type !== 'ObjectExpression')
    return (
      problem(typesNode, 'not a literal'),
      { tools: [], initialGlobals, problems, ...(parameters && { parameters }) }
    );

  const tools: Tool[] = [];
  for (const entry of typesNode.properties as Node[]) {
    const key =
      entry.type === 'Property' && !entry.computed
        ? (entry.key.name ?? entry.key.value)
        : undefined;
    if (typeof key !== 'string') {
      problem(entry, 'a spread or a computed key');
      continue;
    }
    // One global type that cannot be read leaves the others their place.
    const type = literal(entry.value, problem) as
      | {
          description?: string;
          toolbar?: {
            title?: string;
            icon?: Tool['icon'];
            items?: (Json | Item)[];
            dynamicTitle?: boolean;
          };
        }
      | undefined;
    if (!type?.toolbar) continue;
    const { title, icon, items, dynamicTitle } = type.toolbar;
    tools.push({
      name: key,
      reader: 'story',
      title: title ?? type.description ?? key,
      ...(icon && { icon }),
      // Storybook lets an item be its value alone.
      ...(items && {
        items: items.map((item) =>
          item !== null && typeof item === 'object' && !Array.isArray(item) && 'value' in item
            ? {
                value: item.value as Json,
                title:
                  typeof item.title === 'string' || typeof item.title === 'number'
                    ? String(item.title)
                    : said(item.value as Json),
                ...(item.icon && { icon: item.icon as Tool['icon'] }),
              }
            : { value: item as Json, title: said(item as Json) },
        ),
      }),
      ...(dynamicTitle !== undefined && { dynamicTitle }),
    });
  }
  return { tools, initialGlobals, problems, ...(parameters && { parameters }) };
}

/**
 * What every story made with a preview file starts from, from its text: its `tags`
 * (`definePreview({ tags: ['autodocs'] })`), which come after Storybook's own (`DEFAULT_TAGS`), and
 * the parameters the toolbar draws from. What cannot be read there the toolbar says
 * (`readProjectTools`); here it is left out.
 */
export function readPreview(
  file: string,
  code: string,
  root: string,
): { tags: string[]; parameters?: ToolbarParameters; problems: SourceProblem[] } {
  const { program, errors } = parseSync(file, code, {
    lang: path.extname(file).slice(1) as 'ts' | 'tsx' | 'js' | 'jsx',
  });
  const preview = errors.length === 0 ? previewObject(program as unknown as Node) : undefined;
  const problems: SourceProblem[] = [];
  const parameters = readToolbarParameters(preview, (node, what) =>
    problems.push({
      file: path.relative(root, file),
      line: code.slice(0, node.start).split('\n').length,
      message: `this is ${what}`,
    }),
  );
  const node = propertyOf(preview, 'tags');
  const tags = node ? literal(node, () => {}) : [];
  if (Array.isArray(tags) && tags.every((tag) => typeof tag === 'string'))
    return { tags, parameters, problems };
  console.warn(
    `Turbobook: ${file}, line ${code.slice(0, node!.start).split('\n').length}: the tags of a preview file are read from its text, so they are a list of strings written out.`,
  );
  return { tags: [], parameters, problems };
}
