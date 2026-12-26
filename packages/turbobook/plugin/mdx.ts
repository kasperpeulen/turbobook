// A docs page is an MDX file, and this splits one. The split runs through the file from top to
// bottom, one rule: where an element is drawn is read off its import.
//
//   Markdown, and HTML written out in it          the manager, as the HTML it stands for
//   an element imported from `turbobook/blocks`   the manager, as its name and its props, which are data
//   an element imported from the manager file     the manager: a component of its own graph, drawn with
//                                                 its props (data) and its children (parts again)
//   any other JSX or expression                   the author's app code: a story of its own, in a frame
//   `import` and `export` lines                   module code, shared by the stories of the file
//
// So nothing of the MDX file runs in the manager, and the author's app code runs where a story runs:
// on a story page, with the app's renderer and styles. What runs in the manager is what the manager
// links: the core, and the docs components the project's manager file exports. Both halves come
// from one run of MDX's own compiler, with one plugin in it: the parts for the manager are read off
// the tree, and what is left of the tree (the module code, and a component per piece of the
// author's JSX) is what the compiler then writes as a module. A file is compiled twice, by two
// readers that each keep one half: the index keeps the parts, and Vite's transform keeps the module.
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

import { compile } from '@mdx-js/mdx';
import { defaultSchema, sanitize } from 'hast-util-sanitize';
import { toEstree } from 'hast-util-to-estree';
import { toHtml } from 'hast-util-to-html';
import { h } from 'hastscript';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import { rehypeGithubAlerts } from 'rehype-github-alerts';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { createHighlighter, type BundledLanguage } from 'shiki';
import type { Plugin } from 'vite';

import { INLINE_TAG, type BlockProp, type DocsPart, type Json } from '../src/shared/contracts.ts';

/** A node of MDX's tree: Markdown as HTML elements (hast), and MDX's own nodes among them. */
export type Node = {
  type: string;
  position?: { start: { line: number }; end?: { line: number } };
  children?: Node[];
  [key: string]: any;
};
type Resolve = (source: string, importer: string) => Promise<string | undefined>;
/**
 * The modules whose elements the manager draws. `blocks` is the core's (`turbobook/blocks`), as a
 * file. `components` are the modules of docs components the manager links, each file with the name
 * the page knows it by: its path from the project's root. Today that is the project's manager file.
 */
export type Modules = { blocks: string; components: Record<string, string> };

/** The project's manager file, if it has one: `.turbobook/manager.tsx`. */
export const managerFileOf = (root: string) =>
  ['ts', 'tsx', 'js', 'jsx']
    .map((extension) => path.join(root, `.turbobook/manager.${extension}`))
    .find(existsSync);
/** The modules of a project whose elements the manager draws. Asked again for every file, so a manager file that was just made counts. */
export function docsModules(root: string): Modules {
  const manager = managerFileOf(root);
  return {
    blocks: realpathSync(path.join(import.meta.dirname, '../src/addons/docs/blocks.ts')),
    components: manager
      ? { [realpathSync(manager)]: path.relative(root, manager).split(path.sep).join('/') }
      : {},
  };
}

export type Split = {
  /** The file for the manager. */
  parts: DocsPart[];
  /** The line each inline story starts at, in order: story `n` is the `n`th. */
  inline: number[];
  /** The file for a story page: its module code, and `__inline<n>`, a component per inline story. */
  code: string;
  warnings: string[];
};

/** How a piece of the author's JSX stands on a story page, and how the Markdown in it looks: the docs text's own stylesheet. */
const PROSE = path.join(import.meta.dirname, '../src/shared/prose.css');
/** The class of an element that Markdown made, on a story page. There it is styled one by one: nothing of the app's is touched. */
const MADE = 'turbobook-md';
/** The class of the element around one piece of the author's JSX: the piece is as tall as that element, margins and all. */
const PIECE = 'turbobook-inline';

/**
 * The colours of code: Shiki, with GitHub's light and dark themes, made once on the server. The
 * manager gets coloured HTML and runs no highlighter itself.
 */
const LANGS = [
  'tsx',
  'ts',
  'jsx',
  'js',
  'json',
  'css',
  'html',
  'mdx',
  'md',
  'bash',
  'yaml',
] as const;
const highlighter = createHighlighter({
  themes: ['github-light', 'github-dark'],
  langs: [...LANGS],
});
type Highlighter = Awaited<typeof highlighter>;
const ALIASES: Record<string, (typeof LANGS)[number]> = {
  typescript: 'ts',
  javascript: 'js',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  markdown: 'md',
  yml: 'yaml',
};
const hastOf = (shiki: Highlighter, code: string, lang = 'tsx'): Node => {
  const name = ALIASES[lang] ?? lang;
  const known = (LANGS as readonly string[]).includes(name) ? name : 'text';
  // Each colour is `light-dark(light, dark)`: the `color-scheme` where the code stands picks one, as it does for the manager's own colours.
  return shiki.codeToHast(code.replace(/\n$/, ''), {
    lang: known as BundledLanguage,
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: 'light-dark()',
  }) as Node;
};
/** Code as coloured HTML, the way a docs page shows it. */
export async function highlight(code: string, lang?: string): Promise<string> {
  return toHtml(hastOf(await highlighter, code, lang) as never);
}

/** An `id` is a heading's anchor: kept as it is, which is what the anchors and the table of contents link to. */
const SCHEMA = {
  ...defaultSchema,
  clobber: defaultSchema.clobber?.filter((name) => name !== 'id'),
};
/** Markdown here is GitHub's, wherever it is written: tables, task lists, and an alert for a quote that starts with `[!NOTE]`. */
const GITHUB = [remarkGfm];
const alerts = rehypeGithubAlerts({});
const anchors = rehypeAutolinkHeadings({
  behavior: 'prepend',
  properties: { className: ['turbobook-anchor'], ariaHidden: 'true', tabIndex: -1 },
  content: [],
});

/**
 * A part of the tree as HTML for the manager. Only what Markdown can say gets through: a link to
 * `javascript:` would be the author's code running in the manager, one click later. What is added
 * after that is the server's own: the colours of code, an anchor on every heading that has an id,
 * the look of an alert, and what `finish` adds.
 */
const html = (node: Node, shiki: Highlighter, finish?: (tree: Node) => void): string => {
  const clean = sanitize(node as never, SCHEMA) as unknown as Node;
  const coloured = (node: Node): Node => {
    const code =
      node.type === 'element' &&
      node.tagName === 'pre' &&
      node.children?.length === 1 &&
      node.children[0].tagName === 'code'
        ? node.children[0]
        : undefined;
    if (code) {
      const lang = (code.properties?.className as string[] | undefined)
        ?.find((name) => name.startsWith('language-'))
        ?.slice('language-'.length);
      const text = (code.children ?? []).map((child: Node) => child.value ?? '').join('');
      return (hastOf(shiki, text, lang).children as Node[])[0];
    }
    return node.children ? { ...node, children: node.children.map(coloured) } : node;
  };
  const tree = { type: 'root', children: [coloured(clean)] };
  anchors(tree as never);
  // Before the alerts, which are new nodes that do not know their line.
  finish?.(tree);
  alerts(tree as never);
  return toHtml(tree as never);
};

const AUTHORED = new Set([
  'mdxJsxFlowElement',
  'mdxJsxTextElement',
  'mdxFlowExpression',
  'mdxTextExpression',
]);
const some = (node: Node, test: (node: Node) => boolean): boolean =>
  test(node) || (node.children ?? []).some((child) => some(child, test));
export const each = (node: Node, visit: (node: Node) => void): void => (
  visit(node),
  node.children?.forEach((child) => each(child, visit))
);
/** A comment, `{/* … *\/}`: an expression with nothing in it. */
const isComment = (node: Node) =>
  (node.type === 'mdxFlowExpression' || node.type === 'mdxTextExpression') &&
  node.data?.estree?.body.length === 0;
/** Where a name in JavaScript refers to nothing: it is the name of a property, of a prop, or what an import or export is called on the other side. */
const NOT_A_REFERENCE: Record<string, string> = {
  MemberExpression: 'property',
  JSXMemberExpression: 'property',
  Property: 'key',
  MethodDefinition: 'key',
  PropertyDefinition: 'key',
  JSXAttribute: 'name',
  ImportSpecifier: 'imported',
  ExportSpecifier: 'exported',
};
/** The first name a piece of JavaScript refers to for which `test` holds, as an identifier or as an element. */
const named = (code: unknown, test: (name: string) => boolean): string | undefined => {
  if (typeof code !== 'object' || code === null) return;
  const { type, name, computed } = code as { type?: string; name?: unknown; computed?: boolean };
  if ((type === 'Identifier' || type === 'JSXIdentifier') && typeof name === 'string' && test(name))
    return name;
  for (const [key, value] of Object.entries(code)) {
    if (!computed && type !== undefined && NOT_A_REFERENCE[type] === key) continue;
    const found = named(value, test);
    if (found) return found;
  }
};

/**
 * HTML that is written out: `<br />`, `<kbd>`, `<details>` with Markdown in it. MDX has no HTML,
 * only JSX, so this is the one way to write those, and it is no code of the author's: an element
 * with a lowercase name whose attributes are written out and which holds nothing but more of the
 * same. It is prose when Markdown could have said it, which is when the sanitiser leaves it as it
 * is. Anything else (a `style`, a `<script>`, a class of the app's) stays the author's own.
 */
const asHtml = (node: Node): Node | undefined => {
  if (node.type === 'text') return node;
  // `constructor="x"` is a name every object has, which the table of HTML's attributes is not made for.
  const written = (attribute: Node) =>
    attribute.type === 'mdxJsxAttribute' &&
    (attribute.value == null || typeof attribute.value === 'string') &&
    !(attribute.name.toLowerCase() in {});
  const isHtml =
    (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') &&
    /^[a-z][a-z0-9]*$/.test(node.name ?? '') &&
    (node.attributes as Node[]).every(written);
  if (node.type !== 'element' && !isHtml) return;
  const children = (node.children ?? []).map(asHtml);
  if (!children.every((child) => child !== undefined)) return;
  if (node.type === 'element') return { ...node, children };
  // The element as HTML's own tools make it of a name and attributes: a class is a list of names, `colspan` a number.
  const element = h(
    node.name,
    Object.fromEntries(
      (node.attributes as Node[]).map((attribute) => [attribute.name, attribute.value ?? true]),
    ),
  );
  return { ...element, children, position: node.position };
};
/** A tree with its written-out HTML as the elements it stands for, where that is all it is. */
const withHtml = (node: Node): Node => {
  if (node.type !== 'element' && node.type !== 'root') {
    const element = node.type.startsWith('mdxJsx') ? asHtml(node) : undefined;
    // With the sanitiser's own rules, under which an `id` of the author's is not kept as it is: only a heading gets one, from its text.
    return element && toHtml(element as never) === toHtml(sanitize(element as never))
      ? element
      : node;
  }
  return { ...node, children: node.children?.map(withHtml) };
};

class NotData extends Error {}

/** `const <name> = () => <div class="turbobook-inline">…nodes…</div>`, as a node of the tree, for the compiler to write. */
const component = (name: string, nodes: Node[]): Node => {
  const piece = {
    type: 'element',
    tagName: 'div',
    properties: { className: [PIECE] },
    children: nodes,
  };
  const { expression } = toEstree({ type: 'root', children: [piece] } as never).body.at(
    -1,
  ) as unknown as { expression: unknown };
  const arrow = {
    type: 'ArrowFunctionExpression',
    params: [],
    expression: true,
    async: false,
    generator: false,
    body: expression,
  };
  const declaration = {
    type: 'VariableDeclaration',
    kind: 'const',
    declarations: [{ type: 'VariableDeclarator', id: { type: 'Identifier', name }, init: arrow }],
  };
  return {
    type: 'mdxjsEsm',
    value: '',
    data: { estree: { type: 'Program', sourceType: 'module', body: [declaration] } },
  };
};

/** The text a block holds: `<Subtitle>Some words</Subtitle>`. */
const textOf = (node: Node): string =>
  node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join('');

/** The one plugin. */
function split({
  file,
  modules,
  resolve,
  out,
}: {
  file: string;
  modules: Modules;
  resolve: Resolve;
  out: Omit<Split, 'code'>;
}) {
  return async (tree: Node) => {
    const shiki = await highlighter;
    // A comment is no part of the page, wherever it stands.
    each(
      tree,
      (node) => void (node.children &&= node.children.filter((child) => !isComment(child))),
    );
    tree.children = withHtml(tree).children;

    // What the file imports, and where its elements are drawn. An import of a module the manager
    // draws from is not for a story page: it goes.
    type Imported = {
      file: string;
      name: string;
      drawn?: { kind: 'block' } | { kind: 'component'; module: string };
    };
    const imported = new Map<string, Imported>();
    const esm = tree.children!.filter((node) => node.type === 'mdxjsEsm');
    for (const { data } of esm) {
      const kept: Node[] = [];
      for (const statement of data.estree.body as Node[]) {
        if (statement.type !== 'ImportDeclaration') {
          kept.push(statement);
          continue;
        }
        const source: string = statement.source.value;
        // An import that leads nowhere still names a file, for whoever has to say so (`<Meta of>`).
        const from = (
          (await resolve(source, file)) ??
          (source.startsWith('.') ? path.resolve(path.dirname(file), source) : source)
        ).replace(/\?.*$/, '');
        const drawn =
          from === modules.blocks
            ? ({ kind: 'block' } as const)
            : Object.hasOwn(modules.components, from)
              ? ({ kind: 'component', module: modules.components[from] } as const)
              : undefined;
        for (const specifier of statement.specifiers as Node[]) {
          const name =
            specifier.type === 'ImportDefaultSpecifier'
              ? 'default'
              : specifier.type === 'ImportNamespaceSpecifier'
                ? '*'
                : (specifier.imported.name ?? specifier.imported.value);
          imported.set(specifier.local.name, { file: from, name, drawn });
        }
        if (!drawn) kept.push(statement);
      }
      data.estree.body = kept;
    }

    /**
     * Where an element is drawn, if the manager draws it: `<Canvas>`, `<Blocks.Canvas>` of a module
     * imported whole, `<Callout>`, `<Tabs.Tab>`. The name is the export, or a path into it.
     */
    const drawnOf = (
      node: Node,
    ):
      | { kind: 'block'; name: string }
      | { kind: 'component'; module: string; name: string }
      | undefined => {
      if ((node.type !== 'mdxJsxFlowElement' && node.type !== 'mdxJsxTextElement') || !node.name)
        return;
      const [head, ...rest] = (node.name as string).split('.');
      const from = imported.get(head);
      if (!from?.drawn) return;
      const name = (from.name === '*' ? rest : [from.name, ...rest]).join('.');
      return from.drawn.kind === 'block'
        ? { kind: 'block', name }
        : { kind: 'component', module: from.drawn.module, name };
    };
    /**
     * An element of a module that only looks like the manager's: a file in `.turbobook/` that is not
     * the manager file. Imported that way, a docs component would quietly be the app's code in a frame.
     */
    const astray = (node: Node): string | undefined => {
      if ((node.type !== 'mdxJsxFlowElement' && node.type !== 'mdxJsxTextElement') || !node.name)
        return;
      const from = imported.get((node.name as string).split('.')[0]);
      if (
        from &&
        !from.drawn &&
        /[/\\]\.turbobook[/\\]/.test(from.file) &&
        !/[/\\]\.turbobook[/\\]preview(\.[jt]sx?)?$/.test(from.file)
      )
        return path.basename(from.file);
    };
    /** Something the manager draws, somewhere in a piece that is not one itself: as an element, or in the JavaScript of an expression or a prop. */
    const drawnIn = (node: Node): { name: string; line?: number } | undefined => {
      const isDrawn = (name: string) => imported.get(name)?.drawn !== undefined;
      const name =
        drawnOf(node) !== undefined
          ? (node.name as string)
          : (named(node.data?.estree, isDrawn) ??
            named(
              (node.attributes as Node[] | undefined)?.map(
                (attribute) => attribute.value?.data?.estree ?? attribute.data?.estree,
              ),
              isDrawn,
            ));
      if (name) return { name, line: node.position?.start.line };
      for (const child of node.children ?? []) {
        const found = drawnIn(child);
        if (found) return found;
      }
    };
    const misplaced = ({ name, line }: { name: string; line?: number }): DocsPart => ({
      type: 'problem',
      message: `<${name}> on line ${line ?? 0} is inside something else. It is drawn by the manager, so it stands on its own in the file, or inside a docs component of the manager: not inside your own JSX, which runs on a story page, and not inside a sentence, a list or a quote.`,
    });

    /** An expression as data: a literal, or (where `refs`) something the file imports, as a reference. */
    const data = (node: Node, refs: boolean): BlockProp => {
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
        case 'ArrayExpression':
          return node.elements.map((element: Node | null) =>
            data(element ?? { type: 'Hole' }, refs),
          );
        case 'ObjectExpression':
          return Object.fromEntries(
            node.properties.map((property: Node) => {
              if (property.type !== 'Property' || property.computed) throw new NotData();
              return [property.key.name ?? property.key.value, data(property.value, refs)];
            }),
          );
        case 'Identifier': {
          const from = imported.get(node.name);
          if (refs && from && !from.drawn) return { $import: { file: from.file, name: from.name } };
          break;
        }
        case 'MemberExpression': {
          const from =
            node.object.type === 'Identifier' && !node.computed && imported.get(node.object.name);
          if (refs && from && from.name === '*' && !from.drawn)
            return { $import: { file: from.file, name: node.property.name } };
          break;
        }
      }
      throw new NotData();
    };

    /** The props of an element the manager draws, or what is wrong with them. A component's are JSON: nothing it is given can name a story. */
    const propsOf = (node: Node, refs: boolean): Record<string, BlockProp> | string => {
      const props: Record<string, BlockProp> = {};
      for (const attribute of node.attributes as Node[]) {
        if (attribute.type !== 'mdxJsxAttribute') return 'its props are spread.';
        try {
          props[attribute.name] =
            attribute.value == null
              ? true
              : typeof attribute.value === 'string'
                ? attribute.value
                : data(attribute.value.data.estree.body[0].expression, refs);
        } catch (error) {
          if (!(error instanceof NotData)) throw error;
          return `its prop \`${attribute.name}\` is \`${attribute.value.value}\`, which is ${refs ? 'neither a literal nor something this file imports.' : 'not a literal. A docs component is given data: a story goes inside it, as a <Canvas>.'}`;
        }
      }
      return props;
    };
    const problemOf = (node: Node, what: string): DocsPart => ({
      type: 'problem',
      message: `<${node.name}> on line ${node.position?.start.line ?? 0}: ${what} It is drawn by the manager, from data, and none of this file runs there.`,
    });

    const block = (node: Node, name: string): DocsPart => {
      const props = propsOf(node, true);
      if (typeof props === 'string') return problemOf(node, props);
      const children = (node.children as Node[]).filter(
        (child) => !(child.type === 'text' && !child.value.trim()),
      );
      if (children.length > 0) {
        // What a block holds is text: `<Subtitle>Some words</Subtitle>`, or `<Markdown>{readme}</Markdown>` of a string or of a file the page imports.
        const [only] = children;
        if (
          children.length === 1 &&
          (only.type === 'mdxFlowExpression' || only.type === 'mdxTextExpression')
        ) {
          try {
            props.children = data(only.data.estree.body[0].expression, true);
          } catch (error) {
            if (!(error instanceof NotData)) throw error;
            return problemOf(
              node,
              `what it holds, \`{${only.value}}\`, is neither a string nor something this file imports.`,
            );
          }
        } else if (some({ type: 'root', children }, (child) => AUTHORED.has(child.type)))
          return problemOf(node, 'it has something inside it.');
        else props.children = textOf(node).trim();
      }
      return { type: 'block', name, props, line: node.position?.start.line ?? 0 };
    };

    const pieces: Node[][] = [];
    /**
     * A list of children as parts: the file's own, or those of a docs component. Neighbouring pieces
     * of the author's app JSX are one story, so one frame, within one list and never across a
     * component. Pieces are numbered in the order they stand in the file.
     */
    const walk = (nodes: Node[], inComponent: boolean): DocsPart[] => {
      const parts: DocsPart[] = [];
      let last: 'prose' | 'inline' | undefined;
      for (const node of nodes) {
        // Module code is no part of the page. A component of the author's that is written there cannot hold a block either.
        if (node.type === 'mdxjsEsm') {
          const inside = drawnIn(node);
          if (inside) parts.push(misplaced(inside));
          continue;
        }
        // The line ends between two pieces: part of the prose they stand in, and nothing else.
        if (node.type === 'text' && !node.value.trim()) {
          if (last === 'prose') (parts.at(-1) as { html: string }).html += node.value;
          continue;
        }
        const line = node.position?.start.line ?? 0;
        const drawn = drawnOf(node);
        // On a line of its own, or anywhere inside a docs component, which is drawn by the manager too.
        const standsAlone = node.type === 'mdxJsxFlowElement' || inComponent;
        const wrong = drawn ? undefined : astray(node);
        const inside = drawn === undefined || !standsAlone ? drawnIn(node) : undefined;
        if (wrong) {
          parts.push({
            type: 'problem',
            message: `<${node.name}> on line ${line} comes from .turbobook/${wrong}, which the manager does not draw from. A docs component of your own is exported by the project's manager file, and a page imports it from there.`,
          });
          last = undefined;
        } else if (drawn?.kind === 'block' && standsAlone) {
          parts.push(block(node, drawn.name));
          last = undefined;
        } else if (drawn?.kind === 'component' && standsAlone) {
          const props = propsOf(node, false);
          parts.push(
            typeof props === 'string'
              ? problemOf(node, props)
              : {
                  type: 'component',
                  module: drawn.module,
                  name: drawn.name,
                  props: props as Record<string, Json>,
                  children: walk(node.children ?? [], true),
                  line,
                },
          );
          last = undefined;
        } else if (inside) {
          parts.push(misplaced(inside));
          last = undefined;
        } else if (some(node, (inner) => AUTHORED.has(inner.type))) {
          // The author's app code. Markdown around it (the sentence it is in) goes with it, and
          // neighbouring pieces are one story, so one frame.
          if (node.type === 'element')
            out.warnings.push(
              `line ${line}: there is JSX inside Markdown here, so the whole ${node.tagName === 'p' ? 'paragraph' : `<${node.tagName}>`} is the author's own code: it is shown in a frame, which costs a story page.`,
            );
          each(node, (child) => {
            if (child.type === 'element')
              child.properties = {
                ...child.properties,
                className: [...(child.properties?.className ?? []), MADE],
              };
          });
          if (last === 'inline') pieces.at(-1)!.push(node);
          else {
            pieces.push([node]);
            out.inline.push(line);
            parts.push({ type: 'inline', n: pieces.length });
          }
          last = 'inline';
        } else {
          const before = parts.at(-1);
          if (last === 'prose' && before?.type === 'prose') before.html += html(node, shiki);
          else parts.push({ type: 'prose', html: html(node, shiki) });
          last = 'prose';
        }
      }
      // A line end at either end of a list is no part of it.
      return parts.flatMap((part): DocsPart[] =>
        part.type !== 'prose'
          ? [part]
          : part.html.trim()
            ? [{ ...part, html: part.html.trim() }]
            : [],
      );
    };
    out.parts.push(...walk(tree.children!, false));
    tree.children = [...esm, ...pieces.map((nodes, i) => component(`__inline${i + 1}`, nodes))];
  };
}

/**
 * Splits an MDX file. `file` is where it is (its imports are resolved from there), `modules` the
 * modules whose elements the manager draws.
 */
export async function splitMdx(
  source: string,
  file: string,
  {
    modules,
    resolve,
    jsxImportSource,
  }: { modules: Modules; resolve: Resolve; jsxImportSource?: string },
): Promise<Split> {
  const out: Omit<Split, 'code'> = { parts: [], inline: [], warnings: [] };
  // Every heading gets an id from its text, once for the whole file, so no two are the same.
  const compiled = await compile(
    { value: source, path: file },
    {
      jsxImportSource,
      remarkPlugins: GITHUB,
      rehypePlugins: [rehypeSlug, [split, { file, modules, resolve, out }]],
    },
  );
  return { ...out, code: String(compiled) };
}

/** Reads Markdown that is no MDX. HTML written in it is left out. `read` gets its tree, and what makes HTML of a piece of that. */
export async function readMarkdown(
  text: string,
  read: (tree: Node, htmlOf: (node: Node, finish?: (tree: Node) => void) => string) => void,
): Promise<void> {
  const shiki = await highlighter;
  await compile(text, {
    format: 'md',
    remarkPlugins: GITHUB,
    rehypePlugins: [
      rehypeSlug,
      () => (tree: Node) => {
        read(tree, (node, finish) => html(node, shiki, finish));
        // Nothing of it is left to compile.
        tree.children = [];
      },
    ],
  });
}

/** Markdown as the HTML it stands for, the way the prose of a docs page is made. */
export async function markdown(text: string): Promise<string> {
  let made = '';
  await readMarkdown(text, (tree, htmlOf) => void (made = htmlOf(tree)));
  return made;
}

/**
 * An MDX file in the user's own graph: the module a story page loads. It is a story file. Each
 * piece of the author's JSX is a story of the project's preview file, so it gets the app's renderer,
 * its styles and the preview file's decorators like any story, and nothing of it is special to a
 * story page. The JSX is the renderer's: it is compiled against the renderer's package
 * (`@turbobook/vue/jsx-runtime`). `Inline<n>` is the export the index names (`contracts.ts`).
 */
export function mdxStories(
  options: () => Promise<{
    modules: Modules;
    preview?: string;
    jsxImportSource?: string;
    isDocsPage: (file: string) => boolean;
  }>,
): Plugin {
  return {
    name: 'turbobook:mdx',
    enforce: 'pre',
    transform: {
      // `?story` is a docs page without the tests Vitest adds to it (`index.ts`): the same module.
      filter: { id: /\.mdx(\?story)?$/ },
      async handler(source, query) {
        const id = query.replace(/\?story$/, '');
        const { modules, preview, jsxImportSource, isDocsPage } = await options();
        // An MDX file that is no docs page is the app's own, for whatever the app reads MDX with.
        if (!isDocsPage(id)) return;
        const { code, inline } = await splitMdx(source, id, {
          modules,
          jsxImportSource,
          resolve: async (specifier, importer) => (await this.resolve(specifier, importer))?.id,
        });
        if (inline.length === 0) return { code, map: null };
        if (!preview)
          this.error(
            `${id} has JSX of its own, which is shown as a story, and a story is made with the project's preview file. There is no .turbobook/preview file.`,
          );
        const js = JSON.stringify;
        // No padding of a story's: the piece stands in the text of the page, where it was written.
        return {
          code: `${code}
import ${js(PROSE)};
import __preview from ${js(preview)};
const __meta = __preview.meta({ tags: [${js(INLINE_TAG)}], parameters: { layout: 'fullscreen' } });
${inline.map((_, i) => `export const Inline${i + 1} = __meta.story({ render: __inline${i + 1} });`).join('\n')}
`,
          map: null,
        };
      },
    },
  };
}
