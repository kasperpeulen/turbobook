// The story index: the list of stories, read from the story files without running them. CSF4 only:
// `const meta = preview.meta({...})` and `export const Name = meta.story({...})`.
// It holds what the text says for certain: ids, titles, names, tags. What a story's code makes
// (its args, argTypes and parameters) is known once it has run, and comes from its reports.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { glob } from 'node:fs/promises';
import { parseAstAsync } from 'vite';

import type * as contracts from '../src/shared/contracts.ts';
import type { Row } from '../src/shared/tree.ts';
import { parseDocsPage, type Block } from './markdown.ts';

/** The contracts' entry, and two more things the text says: the doc comment above the story, and the line it is on. */
export type StoryEntry = contracts.StoryEntry & { description?: string; line: number };
/** The contracts' entry, and the article of a hand-written page, which today is read as data with the index. */
export type DocsEntry = contracts.DocsEntry & { blocks?: Block[] };

export type Entry = StoryEntry | DocsEntry;
export type StoryIndex = { entries: Map<string, Entry>; rows: Row[] };

type Node = { type: string; start: number; end: number; [key: string]: any };
type Resolve = (source: string, importer: string) => Promise<string | undefined>;

export const toId = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
/** `WithAFoldedSection` is "With A Folded Section", and `HTMLOnly` is "HTML Only". */
const startCase = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/_/g, ' ');

const unwrap = (node: Node): Node =>
  ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression'].includes(node.type) ? unwrap(node.expression) : node;

/** Reads an expression as data. What is not a literal reads as nothing. */
function literal(input: Node): unknown {
  const node = unwrap(input);
  switch (node.type) {
    case 'Literal':
      return node.value;
    case 'TemplateLiteral':
      if (node.expressions.length === 0) return node.quasis[0].value.cooked;
      break;
    case 'UnaryExpression':
      if (node.operator === '-' && node.argument.type === 'Literal') return -node.argument.value;
      if (node.operator === '!' && node.argument.type === 'Literal') return !node.argument.value;
      break;
    case 'Identifier':
      if (node.name === 'undefined') return undefined;
      break;
    case 'ArrayExpression':
      return node.elements.map((element: Node | null) => (element ? literal(element) : null));
  }
  return undefined;
}

/** A property of an object literal, read as data. `undefined` when the object does not have it. */
const value = (node: Node | undefined, name: string): unknown => {
  const found = property(node, name);
  return found ? literal(found) : undefined;
};

const property = (node: Node | undefined, name: string): Node | undefined =>
  node?.type === 'ObjectExpression' ? node.properties.find((p: Node) => p.type === 'Property' && (p.key.name ?? p.key.value) === name)?.value : undefined;

/** The `/** ... *\/` comment that ends right before `position`. */
function docComment(code: string, position: number) {
  const match = /\/\*\*((?:[^*]|\*(?!\/))*)\*\/\s*$/.exec(code.slice(0, position));
  return match?.[1]
    .split('\n')
    .map((line) => line.replace(/^\s*\*? ?/, ''))
    .join('\n')
    .trim();
}

export async function parseStoryFile(file: string, root: string, resolve: Resolve): Promise<StoryEntry[]> {
  const code = await readFile(file, 'utf8');
  const program = (await parseAstAsync(code, { lang: file.endsWith('x') ? 'tsx' : 'ts' })) as unknown as { body: Node[] };
  const imports = new Map<string, { source: string; imported: string }>();
  let metaName: string | undefined;
  let metaInput: Node | undefined;
  const stories: { exportName: string; input?: Node; base?: string; start: number }[] = [];

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      for (const specifier of statement.specifiers) {
        imports.set(specifier.local.name, {
          source: statement.source.value,
          imported: specifier.type === 'ImportDefaultSpecifier' ? 'default' : (specifier.imported?.name ?? '*'),
        });
      }
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration') continue;
    for (const { id, init } of declaration.declarations) {
      const call = init && unwrap(init);
      if (call?.type !== 'CallExpression' || call.callee.type !== 'MemberExpression') continue;
      const method = call.callee.property.name;
      const input = call.arguments[0] && unwrap(call.arguments[0]);
      if (method === 'meta') {
        metaName = id.name;
        metaInput = input;
      } else if (statement.type === 'ExportNamedDeclaration' && (method === 'story' || method === 'extend')) {
        stories.push({ exportName: id.name, input, base: method === 'extend' ? call.callee.object.name : undefined, start: statement.start });
      }
    }
  }
  if (!metaName) return [];

  const importPath = `/${path.relative(root, file).split(path.sep).join('/')}`;
  const title = (value(metaInput, 'title') as string | undefined) ?? autoTitle(importPath);
  const componentNode = property(metaInput, 'component');
  const componentImport = componentNode?.type === 'Identifier' ? imports.get(componentNode.name) : undefined;
  const componentFile = componentImport && (await resolve(componentImport.source, file));
  const component = componentImport && componentFile ? { file: componentFile, exportName: componentImport.imported, name: componentNode!.name } : undefined;
  // A story that plays says so with a tag, as in Storybook. A play function on the meta is every story's.
  const meta = { tags: [...((value(metaInput, 'tags') as string[] | undefined) ?? []), ...(property(metaInput, 'play') ? ['play-fn'] : [])] };

  const byExport = new Map<string, StoryEntry>();
  for (const story of stories) {
    const base = (story.base && byExport.get(story.base)) || meta;
    const name = (value(story.input, 'name') as string | undefined) ?? startCase(story.exportName);
    byExport.set(story.exportName, {
      type: 'story',
      id: `${toId(title)}--${toId(startCase(story.exportName))}`,
      title,
      name,
      exportName: story.exportName,
      importPath,
      componentId: toId(title),
      // An extended story inherits the tag with the play function.
      tags: [...new Set([...base.tags, ...((value(story.input, 'tags') as string[] | undefined) ?? []), ...(property(story.input, 'play') ? ['play-fn'] : [])])],
      description: docComment(code, story.start),
      line: code.slice(0, story.start).split('\n').length,
      component,
    });
  }
  return [...byExport.values()];
}

const autoTitle = (importPath: string) =>
  importPath
    .replace(/^\/(src\/)?/, '')
    .replace(/\.stories\.\w+$/, '')
    .split('/')
    .filter((part, i, parts) => part !== parts[i - 1])
    .join('/');

/** The index of a project: every story, a docs page per documented component, and the sidebar rows. */
export async function buildIndex(root: string, patterns: string[], resolve: Resolve, cache = new Map<string, Promise<Entry[]>>()): Promise<StoryIndex> {
  // Pattern by pattern, so the files of the first one come first. A file belongs to the first pattern that names it.
  const files: string[] = [];
  const patternOf = new Map<string, number>();
  for (const [index, pattern] of patterns.entries()) {
    const found: string[] = [];
    // Files only: Vitest keeps the picture of a story in a folder named after the story's file, which a pattern matches too.
    for await (const entry of glob(pattern, { cwd: root, withFileTypes: true, exclude: (entry) => entry.name === 'node_modules' })) if (entry.isFile()) found.push(path.join(entry.parentPath, entry.name));
    for (const file of found.sort()) {
      if (patternOf.has(file)) continue;
      patternOf.set(file, index);
      files.push(file);
    }
  }

  const perFile = await Promise.all(
    files.map((file) => {
      if (!cache.has(file)) cache.set(file, file.endsWith('.md') ? parseDocsPage(file, root).then((page) => [page]) : parseStoryFile(file, root, resolve));
      return cache.get(file)!;
    }),
  );
  for (const file of cache.keys()) if (!files.includes(file)) cache.delete(file);

  const entries = new Map<string, Entry>();
  const byTitle = new Map<string, Entry[]>();
  // A section is where the first pattern that has a story of it puts it.
  const rootOf = (title: string) => title.split('/')[0];
  const placeOf = new Map<string, number>();
  for (const [index, entry] of perFile.flatMap((found, index) => found.map((entry) => [index, entry] as const))) {
    if (!placeOf.has(rootOf(entry.title))) placeOf.set(rootOf(entry.title), patternOf.get(files[index])!);
    const list = byTitle.get(entry.title) ?? [];
    // A component tagged `autodocs` gets a generated docs page, listed before its stories.
    if (entry.type === 'story' && list.length === 0 && entry.tags.includes('autodocs')) {
      list.push({ type: 'docs', id: `${entry.componentId}--docs`, title: entry.title, name: 'Docs', importPath: entry.importPath, tags: [], of: entry.componentId });
    }
    list.push(entry);
    byTitle.set(entry.title, list);
  }

  // Rows in reading order. The sections follow the patterns, in the order the project lists them:
  // that is how a project says what comes first. The sections of one pattern, and the
  // titles of a section, are sorted. Each path segment is a branch, and the pages are leaves.
  const rows: Row[] = [];
  let open: string[] = [];
  const inOrder = (a: string, b: string) => placeOf.get(rootOf(a))! - placeOf.get(rootOf(b))! || rootOf(a).localeCompare(rootOf(b)) || a.localeCompare(b);
  for (const title of [...byTitle.keys()].sort(inOrder)) {
    const pages = byTitle.get(title)!;
    const parts = title.split('/');
    // A hand-written page is a leaf at its own title; a component is a branch with its pages below.
    const branches = pages[0].type === 'docs' && !pages[0].of ? parts.slice(0, -1) : parts;
    const shared = branches.findIndex((part, i) => open[i] !== part);
    for (let depth = shared === -1 ? branches.length : shared; depth < branches.length; depth++) {
      const type = depth === branches.length - 1 && branches === parts ? 'c' : depth === 0 ? 'r' : 'g';
      rows.push([toId(branches.slice(0, depth + 1).join('/')), branches[depth], type, depth]);
    }
    open = branches;
    for (const page of pages) {
      entries.set(page.id, page);
      const row: Row = [page.id, branches === parts ? page.name : parts.at(-1)!, page.type === 'docs' ? 'd' : 's', branches.length];
      // What the tag filter offers: the tags someone wrote, and `play-fn`. `autodocs` asks for a page, it says nothing about the story.
      const tags = page.type === 'story' ? page.tags.filter((tag) => tag !== 'autodocs') : [];
      if (tags.length > 0) row.push(tags);
      rows.push(row);
    }
  }
  return { entries, rows };
}
