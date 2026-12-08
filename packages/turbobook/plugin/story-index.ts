// The story index: the list of stories and docs pages, read from their files without running them.
// A story file is CSF4 only: `const meta = preview.meta({...})` and `export const Name = meta.story({...})`.
// A story that is its render alone may be written as that function, `meta.story(() => <Button />)`:
// it has no annotations to read, so its name is its export's and its tags are its meta's.
// A docs page is an MDX file (`mdx.ts` splits it), or the page a component gets for the tag `autodocs`.
// The index holds what the text says for certain: ids, titles, names, tags. What a story's code makes
// (its args, argTypes and parameters) is known once it has run, and comes from its reports.
import { readFile } from 'node:fs/promises';
import { glob } from 'node:fs/promises';
import path from 'node:path';

import { parseSync, type ESTree } from 'vite';

import {
  combineTags,
  DEFAULT_TAGS,
  INLINE_TAG,
  inlineStoryId,
  isInline,
  type BlockProp,
  type DocsPart,
  type ImportRef,
  type SourceProblem,
  type ToolbarParameters,
} from '../src/shared/contracts.ts';
import type * as contracts from '../src/shared/contracts.ts';
import type { Part, Subcomponent } from '../src/shared/subcomponents.ts';
import { mergeParameters } from '../src/shared/toolbar.ts';
import type { Row } from '../src/shared/tree.ts';
import { docsModules, splitMdx, type Modules } from './mdx.ts';
import { readGlobals, readPreview, readToolbarParameters, type Node } from './project-tools.ts';
import { definePreviewSource } from './renderer.ts';

/** The contracts' entry, and what else the text says: the doc comment above the story, the line it is on, and the story as it is written. */
export type StoryEntry = contracts.StoryEntry & {
  description?: string;
  line: number;
  code?: string;
  /** What the meta says under the page's title: `parameters.docs.subtitle`, when it is written as text. */
  subtitle?: string;
  /** The preview file the meta is made with (`preview.meta(…)`), whose `tags` every story of the file starts from. */
  preview?: string;
  /** The meta's tags as written: a generated docs page has them, as in Storybook, and not those of a story. */
  metaTags?: string[];
  /** How the meta says its component is put together of others: its `subcomponents`, a tree of JSX, read as a pattern. */
  subcomponents?: Subcomponent;
};
/** A docs page with its parts. */
export type DocsEntry = contracts.DocsPage;

export type Entry = StoryEntry | DocsEntry;
/** `previews`: the preview files whose tags are in it. A change to one is a change to the list. */
export type StoryIndex = { entries: Map<string, Entry>; rows: Row[]; previews: string[] };

/** An MDX file as it was read. What its page is called, and whose it is, is known next to the stories. */
type DocsFile = {
  importPath: string;
  parts: DocsPart[];
  inline: number[];
  title?: string;
  of?: string;
};
type Parsed = StoryEntry[] | DocsFile;

type Resolve = (source: string, importer: string) => Promise<string | undefined>;

/** Storybook's own tags, which the tag filter does not offer. */
const BUILT_IN_TAGS = new Set([...DEFAULT_TAGS, 'autodocs', 'screenshot']);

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

/** The expression inside what TypeScript wraps around it: `x as T` and `x!` are `x`. */
const unwrap = (node: ESTree.Expression): ESTree.Expression =>
  node.type === 'TSAsExpression' ||
  node.type === 'TSSatisfiesExpression' ||
  node.type === 'TSNonNullExpression'
    ? unwrap(node.expression)
    : node;

/** Reads an expression as data. What is not a literal reads as nothing. */
function literal(input: ESTree.Expression): unknown {
  const node = unwrap(input);
  switch (node.type) {
    case 'Literal':
      return node.value;
    case 'TemplateLiteral':
      if (node.expressions.length === 0) return node.quasis[0].value.cooked;
      break;
    case 'UnaryExpression':
      if (node.argument.type !== 'Literal') break;
      if (node.operator === '-' && typeof node.argument.value === 'number')
        return -node.argument.value;
      if (node.operator === '!') return !node.argument.value;
      break;
    case 'Identifier':
      if (node.name === 'undefined') return undefined;
      break;
    case 'ArrayExpression':
      return node.elements.map((element) =>
        element === null ? null : element.type === 'SpreadElement' ? undefined : literal(element),
      );
  }
  return undefined;
}

/** A property of an object literal, read as data. `undefined` when the object does not have it. */
const value = (node: ESTree.Expression | undefined, name: string): unknown => {
  const found = property(node, name);
  return found ? literal(found) : undefined;
};

/** The name a property is written under: `title` and `'title'`, not `[title]`. */
const keyOf = ({ key, computed }: ESTree.ObjectProperty) =>
  computed
    ? undefined
    : key.type === 'Identifier'
      ? key.name
      : key.type === 'Literal'
        ? key.value
        : undefined;

function property(
  node: ESTree.Expression | undefined,
  name: string,
): ESTree.Expression | undefined {
  if (node?.type !== 'ObjectExpression') return undefined;
  for (const candidate of node.properties)
    if (candidate.type === 'Property' && keyOf(candidate) === name) return candidate.value;
}

/** What an import takes from its module: a name, `default`, or `*` for all of it. */
const importedName = (specifier: ESTree.ImportDeclarationSpecifier) =>
  specifier.type === 'ImportDefaultSpecifier'
    ? 'default'
    : specifier.type === 'ImportNamespaceSpecifier'
      ? '*'
      : specifier.imported.type === 'Identifier'
        ? specifier.imported.name
        : specifier.imported.value;

/** What `subcomponents` is written with, as the pattern reads each. */
const MARKERS = { Many: 'many', OneOf: 'oneOf', Optional: 'optional' } as const;
type Marker = (typeof MARKERS)[keyof typeof MARKERS];
const isMarker = (name: string): name is keyof typeof MARKERS => name in MARKERS;

/**
 * The names a story file has `Many`, `OneOf` and `Optional` under. They are the renderer's, and
 * the renderer is the module the file's preview imports `definePreview` from: so a name is one of
 * them when the file imports it from that same module, however either of the two writes the import.
 */
async function markersOf(
  file: string,
  preview: string | undefined,
  imports: Map<string, { source: string; imported: string }>,
  resolve: Resolve,
): Promise<Map<string, Marker>> {
  // By its own name, or off all of a module: `<Many>`, `<turbobook.Many>`.
  const named = [...imports].flatMap(([local, from]): [string, typeof from][] =>
    from.imported === '*'
      ? Object.keys(MARKERS).map((name) => [`${local}.${name}`, { ...from, imported: name }])
      : isMarker(from.imported)
        ? [[local, from]]
        : [],
  );
  const code = named.length > 0 && preview && (await readFile(preview, 'utf8').catch(() => ''));
  const source = code && definePreviewSource(preview, code);
  const renderer = source && (await resolve(source, preview));
  const markers = new Map<string, Marker>();
  for (const [local, from] of renderer ? named : [])
    if (isMarker(from.imported) && (await resolve(from.source, file)) === renderer)
      markers.set(local, MARKERS[from.imported]);
  return markers;
}

/**
 * A meta's `subcomponents` as a pattern (`shared/subcomponents.ts`): its tree of JSX, read place
 * by place. A tag named as the renderer's `Many`, `OneOf` or `Optional` (`markers`) is that, a
 * fragment is a group, and any other tag is an element, with what it is given as it is written.
 * Code between braces says nothing of how the component is put together, and is passed by.
 */
function readSubcomponents(
  node: ESTree.Expression | undefined,
  code: string,
  markers: Map<string, Marker>,
): Subcomponent | undefined {
  const parts = (children: ESTree.JSXChild[]): Part[] =>
    children.flatMap((child): Part[] => {
      if (child.type === 'JSXFragment') return [{ is: 'group', parts: parts(child.children) }];
      if (child.type !== 'JSXElement') return [];
      const { start, end } = child.openingElement.name;
      const local = code.slice(start, end);
      const marker = markers.get(local);
      const inner = parts(child.children);
      if (marker) return [{ is: marker, parts: inner }];
      // What the tag gives: from its name to where it ends, without the end itself.
      const attributes = code
        .slice(end, child.openingElement.end)
        .replace(/\s*\/?>$/, '')
        // One a line in the tree is one after the other in a story.
        .replaceAll(/\s*\n\s*/g, ' ');
      const text = child.children.every((part) => part.type === 'JSXText')
        ? child.children
            .map((part) => (part.type === 'JSXText' ? part.value : ''))
            .join('')
            .trim()
            .replaceAll(/\s+/g, ' ')
        : '';
      return [
        {
          is: 'element',
          name: local,
          attributes: attributes.trimEnd(),
          ...(text && { text }),
          parts: inner,
        },
      ];
    });
  const [root, ...more] = node?.type === 'JSXElement' ? parts([node]) : [];
  return root?.is === 'element' && more.length === 0 ? root : undefined;
}

/** The `/** ... *\/` comment that ends right before `position`. */
function docComment(code: string, position: number) {
  const match = /\/\*\*((?:[^*]|\*(?!\/))*)\*\/\s*$/.exec(code.slice(0, position));
  return match?.[1]
    .split('\n')
    .map((line) => line.replace(/^\s*\*? ?/, ''))
    .join('\n')
    .trim();
}

export async function parseStoryFile(
  file: string,
  root: string,
  resolve: Resolve,
): Promise<StoryEntry[]> {
  const code = await readFile(file, 'utf8');
  // Without brackets in the tree, as `parseAstAsync` gave it: `component: (Button)` is `Button`.
  const { program, errors } = parseSync(file, code, { preserveParens: false });
  // A file that cannot be read is not a file without stories: the index says so (see `readIndex`).
  if (errors.length > 0)
    throw new Error(
      `${path.relative(root, file)} could not be parsed.\n${errors[0].codeframe ?? errors[0].message}`,
    );
  const imports = new Map<string, { source: string; imported: string }>();
  let metaName: string | undefined;
  let metaInput: ESTree.Expression | undefined;
  /** What `.meta(…)` is called on: the preview, as the file imports it. */
  let previewName: string | undefined;
  const stories: {
    exportName: string;
    input?: ESTree.Expression;
    base?: string;
    start: number;
    end: number;
  }[] = [];

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      for (const specifier of statement.specifiers)
        imports.set(specifier.local.name, {
          source: statement.source.value,
          imported: importedName(specifier),
        });
    }
    const declaration =
      statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration') continue;
    for (const { id, init } of declaration.declarations) {
      const call = init && unwrap(init);
      if (
        id.type !== 'Identifier' ||
        call?.type !== 'CallExpression' ||
        call.callee.type !== 'MemberExpression' ||
        call.callee.property.type !== 'Identifier'
      )
        continue;
      const { object, property: method } = call.callee;
      const first = call.arguments.at(0);
      const input = first && first.type !== 'SpreadElement' ? unwrap(first) : undefined;
      if (method.name === 'meta') {
        metaName = id.name;
        metaInput = input;
        previewName = object.type === 'Identifier' ? object.name : undefined;
      } else if (
        statement.type === 'ExportNamedDeclaration' &&
        (method.name === 'story' || method.name === 'extend')
      ) {
        stories.push({
          exportName: id.name,
          input,
          base: method.name === 'extend' && object.type === 'Identifier' ? object.name : undefined,
          start: statement.start,
          end: statement.end,
        });
      }
    }
  }
  if (!metaName) return [];

  const importPath = `/${path.relative(root, file).split(path.sep).join('/')}`;
  const previewImport = previewName ? imports.get(previewName) : undefined;
  const preview = previewImport && (await resolve(previewImport.source, file));
  const title = (value(metaInput, 'title') as string | undefined) ?? autoTitle(importPath);
  const componentNode = property(metaInput, 'component');
  const componentName = componentNode?.type === 'Identifier' ? componentNode.name : undefined;
  const componentImport = componentName ? imports.get(componentName) : undefined;
  const componentFile = componentImport && (await resolve(componentImport.source, file));
  const component =
    componentName && componentImport && componentFile
      ? { file: componentFile, exportName: componentImport.imported, name: componentName }
      : undefined;
  /** What the toolbar draws from, of a meta or a story: its parameters and its own globals, and what of them is not a literal. */
  const toolbarOf = (node: ESTree.Expression | undefined) => {
    const problems: SourceProblem[] = [];
    const problem = (at: Node, what: string) =>
      problems.push({
        file: path.relative(root, file),
        line: code.slice(0, at.start).split('\n').length,
        message: `this is ${what}`,
      });
    const parameters = readToolbarParameters(node as unknown as Node, problem);
    const globals = readGlobals(node as unknown as Node, problem);
    return { parameters, globals, problems };
  };
  // A story that plays says so with a tag, as in Storybook. A play function on the meta is every story's.
  const metaToolbar = toolbarOf(metaInput);
  const meta = {
    parameters: metaToolbar.parameters,
    // What of the meta's globals cannot be read is not known, and locks nothing.
    globals: metaToolbar.globals?.read,
    problems: metaToolbar.problems,
    tags: [
      ...((value(metaInput, 'tags') as string[] | undefined) ?? []),
      ...(property(metaInput, 'play') ? ['play-fn'] : []),
    ],
  };
  const subtitle = value(property(property(metaInput, 'parameters'), 'docs'), 'subtitle');
  const tree = property(metaInput, 'subcomponents');
  const subcomponents =
    tree && readSubcomponents(tree, code, await markersOf(file, preview, imports, resolve));

  const byExport = new Map<string, StoryEntry>();
  for (const story of stories) {
    const base = (story.base && byExport.get(story.base)) || meta;
    const own = toolbarOf(story.input);
    const parameters = mergeParameters<ToolbarParameters>(base.parameters, own.parameters);
    const problems = [...(base.problems ?? []), ...own.problems];
    // A story's own globals go over its meta's, key by key, as on the story page. One it writes and
    // the server cannot read is not known, so neither is its meta's value for it: it is not locked.
    const unread = own.globals?.unread ?? [];
    const kept =
      unread === 'all'
        ? {}
        : Object.fromEntries(
            Object.entries(base.globals ?? {}).filter(([key]) => !unread.includes(key)),
          );
    const globals = base.globals || own.globals ? { ...kept, ...own.globals?.read } : undefined;
    const name = (value(story.input, 'name') as string | undefined) ?? startCase(story.exportName);
    byExport.set(story.exportName, {
      type: 'story',
      id: `${toId(title)}--${toId(startCase(story.exportName))}`,
      title,
      name,
      exportName: story.exportName,
      importPath,
      componentId: toId(title),
      // As they are written, the meta's and then the story's: `buildIndex` puts Storybook's and the preview file's before them.
      // An extended story inherits the tag with the play function.
      tags: [
        ...new Set([
          ...base.tags,
          ...((value(story.input, 'tags') as string[] | undefined) ?? []),
          ...(property(story.input, 'play') ? ['play-fn'] : []),
        ]),
      ],
      // An extended story renders as the one it extends, unless it says otherwise.
      ...(typeof subtitle === 'string' && { subtitle }),
      ...(preview && { preview }),
      ...(subcomponents && { subcomponents }),
      ...(parameters && { parameters }),
      ...(globals && { globals }),
      ...(problems.length > 0 && { problems }),
      metaTags: (value(metaInput, 'tags') as string[] | undefined) ?? [],
      description: docComment(code, story.start),
      line: code.slice(0, story.start).split('\n').length,
      code: code.slice(story.start, story.end),
      component,
    });
  }
  return [...byExport.values()];
}

const autoTitle = (importPath: string) =>
  importPath
    .replace(/^\/(src\/)?/, '')
    .replace(/\.(stories\.\w+|mdx)$/, '')
    .split('/')
    .filter((part, i, parts) => part !== parts[i - 1])
    .join('/');

/**
 * An MDX file. `<Meta title="…">` names its page, and `<Meta of={Stories}>` makes it the page of
 * those stories' component, where `Stories` is a story file the MDX file imports whole.
 */
export async function parseDocsFile(
  file: string,
  root: string,
  resolve: Resolve,
  modules: Modules,
): Promise<DocsFile> {
  const importPath = `/${path.relative(root, file).split(path.sep).join('/')}`;
  const { parts, inline, warnings } = await splitMdx(await readFile(file, 'utf8'), file, {
    modules,
    resolve,
  });
  for (const warning of warnings) console.warn(`Turbobook: ${importPath}, ${warning}`);
  const meta = parts.find((part) => part.type === 'block' && part.name === 'Meta');
  const { title, of } = (meta?.type === 'block' ? meta.props : {}) as {
    title?: string;
    of?: Partial<ImportRef>;
  };
  if (of !== undefined && of.$import?.name !== '*')
    parts.unshift({
      type: 'problem',
      message: `<Meta of> takes a story file that this file imports whole: \`import * as ButtonStories from './Button.stories'\`, and then \`of={ButtonStories}\`.`,
    });
  return {
    importPath,
    parts,
    inline,
    title: typeof title === 'string' ? title : undefined,
    of: of?.$import?.name === '*' ? of.$import.file : undefined,
  };
}

/** The index of a project: every story, the docs pages, and the sidebar rows. */
export async function buildIndex(
  root: string,
  patterns: string[],
  resolve: Resolve,
  cache = new Map<string, Promise<Parsed>>(),
  modules: Modules = docsModules(root),
  /** Tags every story starts with after Storybook's own, before its preview file's. */
  projectTags: string[] = [],
): Promise<StoryIndex> {
  // Pattern by pattern, so the files of the first one come first. A file belongs to the first pattern that names it.
  const files: string[] = [];
  const patternOf = new Map<string, number>();
  for (const [index, pattern] of patterns.entries()) {
    const found: string[] = [];
    // Files only: Vitest keeps the picture of a story in a folder named after the story's file, which a pattern matches too.
    for await (const entry of glob(pattern, {
      cwd: root,
      withFileTypes: true,
      exclude: (entry) => entry.name === 'node_modules',
    }))
      if (entry.isFile()) found.push(path.join(entry.parentPath, entry.name));
    for (const file of found.sort()) {
      if (patternOf.has(file)) continue;
      patternOf.set(file, index);
      files.push(file);
    }
  }

  const perFile = await Promise.all(
    files.map((file) =>
      cache.getOrInsertComputed(file, () =>
        file.endsWith('.mdx')
          ? parseDocsFile(file, root, resolve, modules)
          : parseStoryFile(file, root, resolve),
      ),
    ),
  );
  for (const file of cache.keys()) if (!files.includes(file)) cache.delete(file);

  const byTitle = new Map<string, Entry[]>();
  const under = (title: string) => byTitle.getOrInsertComputed(title, () => []);
  // A story's tags as Storybook combines them: its own defaults, the preview file's, the meta's, the story's.
  const read = new Map<string, Promise<ReturnType<typeof readPreview>>>();
  const previewOf = (file: string) =>
    read.getOrInsertComputed(file, async () =>
      readPreview(file, await readFile(file, 'utf8').catch(() => ''), root),
    );
  const startOf = async (story: StoryEntry) => [
    ...DEFAULT_TAGS,
    ...projectTags,
    ...(story.preview ? (await previewOf(story.preview)).tags : []),
  ];
  const stories = await Promise.all(
    perFile
      .filter((parsed): parsed is StoryEntry[] => Array.isArray(parsed))
      .flat()
      .map(async (story) => {
        // The toolbar's parameters: the preview file's, and the meta's and the story's over them.
        const parameters = mergeParameters<ToolbarParameters>(
          story.preview ? (await previewOf(story.preview)).parameters : undefined,
          story.parameters,
        );
        // What of the preview file's the toolbar could not read is the story's too: a project can have more than one.
        const problems = [
          ...(story.preview ? (await previewOf(story.preview)).problems : []),
          ...(story.problems ?? []),
        ];
        return {
          ...story,
          tags: combineTags(...(await startOf(story)), ...story.tags),
          ...(parameters && { parameters }),
          ...(problems.length > 0 && { problems }),
        };
      }),
  );

  // A prop that names an import names a story or a story file, where the import is one.
  const link = (prop: BlockProp): BlockProp => {
    if (Array.isArray(prop)) return prop.map(link);
    if (typeof prop !== 'object' || prop === null) return prop;
    if (!('$import' in prop) || typeof prop.$import !== 'object' || prop.$import === null)
      return Object.fromEntries(Object.entries(prop).map(([key, value]) => [key, link(value)]));
    const { file, name } = (prop as ImportRef).$import;
    const from = stories.filter((story) => path.join(root, story.importPath) === file);
    const story = from.find((story) => story.exportName === name);
    return story
      ? { $story: story.id }
      : name === '*' && from.length > 0
        ? { $stories: from[0].componentId }
        : prop;
  };

  // The written pages first: a page of a component stands before its stories, and takes the place of a generated one.
  const written = new Map<string, DocsEntry>();
  for (const docs of perFile.filter((parsed): parsed is DocsFile => !Array.isArray(parsed))) {
    const documented = docs.of
      ? stories.find((story) => path.join(root, story.importPath) === docs.of)
      : undefined;
    const title = documented?.title ?? docs.title ?? autoTitle(docs.importPath);
    // A page that names a title which has stories is the page of those too.
    const of =
      documented?.componentId ??
      (stories.some((story) => story.title === title) ? toId(title) : undefined);
    const page: DocsEntry = {
      type: 'docs',
      id: `${toId(title)}--docs`,
      title,
      name: of ? 'Docs' : title.split('/').at(-1)!,
      importPath: docs.importPath,
      tags: [],
      of,
    };
    // The blocks inside a docs component too.
    const linked = (part: DocsPart): DocsPart =>
      part.type === 'block'
        ? { ...part, props: link(part.props) as Record<string, BlockProp> }
        : part.type === 'component'
          ? { ...part, children: part.children.map(linked) }
          : part;
    const parts = (page.parts = docs.parts.map(linked));
    // A page has one file. A second file that says it is the same page is not taken, and the page says so.
    const first = written.get(page.id);
    if (first) {
      first.parts = [
        {
          type: 'problem',
          message: `${docs.importPath.slice(1)} says it is this page too. A page has one file, and this is ${first.importPath.slice(1)}.`,
        },
        ...first.parts!,
      ];
      continue;
    }
    written.set(page.id, page);
    if (docs.of && !documented)
      parts.unshift({
        type: 'problem',
        message: `<Meta of> names ${path.relative(root, docs.of)}, and no story of the project is in that file.`,
      });
    under(title).push(
      page,
      // The author's own JSX: stories that the sidebar leaves out (`contracts.ts`).
      ...docs.inline.map((line, i): StoryEntry => ({
        type: 'story',
        id: inlineStoryId(page.id, i + 1),
        title,
        name: `${page.name} inline ${i + 1}`,
        exportName: `Inline${i + 1}`,
        importPath: docs.importPath,
        componentId: toId(title),
        tags: [INLINE_TAG],
        line,
      })),
    );
  }
  for (const story of stories) {
    const list = under(story.title);
    // A component tagged `autodocs` gets a generated docs page, listed before its stories, unless a page was written for it.
    // Its tags are those of the preview file and the meta, and `autodocs`, as in Storybook: so `!dev` on the meta leaves it out of the sidebar too.
    if (story.tags.includes('autodocs') && list[0]?.type !== 'docs') {
      list.unshift({
        type: 'docs',
        id: `${story.componentId}--docs`,
        title: story.title,
        name: 'Docs',
        importPath: story.importPath,
        tags: combineTags(...(await startOf(story)), ...(story.metaTags ?? []), 'autodocs'),
        of: story.componentId,
      });
    }
    list.push(story);
  }

  // What the sidebar shows: a page tagged `dev` (every story, unless it says `!dev`, and a generated
  // page unless its meta does), and a page that was written. The rest has an address and no row.
  // An inline story is a piece of its page.
  const shown = (page: Entry): boolean =>
    page.type === 'story'
      ? !isInline(page) && page.tags.includes('dev')
      : page.parts !== undefined || page.tags.includes('dev');

  // Rows in reading order. The sections follow the patterns, in the order the project lists them:
  // that is how a project says what comes first. A section is where the first pattern that has a
  // page of it puts it. The sections of one pattern, and the titles of a section, are sorted.
  // Each path segment is a branch, and the pages are leaves.
  const rootOf = (title: string) => title.split('/')[0];
  const placeOf = new Map<string, number>();
  for (const [title, pages] of byTitle) {
    for (const page of pages.filter(shown))
      placeOf.set(
        rootOf(title),
        Math.min(
          placeOf.get(rootOf(title)) ?? Infinity,
          patternOf.get(path.join(root, page.importPath)) ?? Infinity,
        ),
      );
  }
  const inOrder = (a: string, b: string) =>
    (placeOf.get(rootOf(a)) ?? Infinity) - (placeOf.get(rootOf(b)) ?? Infinity) ||
    rootOf(a).localeCompare(rootOf(b)) ||
    a.localeCompare(b);
  const entries = new Map<string, Entry>();
  const rows: Row[] = [];
  let open: string[] = [];
  for (const title of [...byTitle.keys()].sort(inOrder)) {
    const all = byTitle.get(title)!;
    for (const page of all) entries.set(page.id, page);
    const pages = all.filter(shown);
    if (pages.length === 0) continue;
    const parts = title.split('/');
    // A page on its own is a leaf at its own title; a component is a branch with its pages below.
    const branches = pages[0].type === 'docs' && !pages[0].of ? parts.slice(0, -1) : parts;
    const shared = branches.findIndex((part, i) => open[i] !== part);
    for (let depth = shared === -1 ? branches.length : shared; depth < branches.length; depth++) {
      const type =
        depth === branches.length - 1 && branches === parts ? 'c' : depth === 0 ? 'r' : 'g';
      rows.push([toId(branches.slice(0, depth + 1).join('/')), branches[depth], type, depth]);
    }
    open = branches;
    for (const page of pages) {
      const row: Row = [
        page.id,
        branches === parts ? page.name : parts.at(-1)!,
        page.type === 'docs' ? 'd' : 's',
        branches.length,
      ];
      // What the tag filter offers: the tags someone wrote, and `play-fn`. Storybook's own say
      // where a story is (`dev`, `test`) or ask for a page (`autodocs`), not what it is about.
      const tags = page.type === 'story' ? page.tags.filter((tag) => !BUILT_IN_TAGS.has(tag)) : [];
      if (tags.length > 0) row.push(tags);
      rows.push(row);
    }
  }
  const previews = [...new Set(stories.flatMap((story) => (story.preview ? [story.preview] : [])))];
  return { entries, rows, previews };
}
