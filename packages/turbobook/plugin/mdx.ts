// A docs page is an MDX file, and this splits one. The split runs through the file from top to
// bottom, one rule:
//
//   Markdown, and HTML written out in it          the manager, as the HTML it stands for
//   an element imported from a blocks module      the manager, as its name and its props, which are data
//   any other JSX or expression                   the author's own code: a story of its own, in a frame
//   `import` and `export` lines                   module code, shared by the stories of the file
//
// So the manager gets data and never the author's code, and the author's code runs where a story
// runs: on a story page, with the app's renderer and styles. Both halves come from one run of MDX's
// own compiler, with one plugin in it: the parts for the manager are read off the tree, and what
// is left of the tree (the module code, and a component per piece of the author's JSX) is what the
// compiler then writes as a module. A file is compiled twice, by two readers that each keep one
// half: the index keeps the parts, and Vite's transform keeps the module.
import path from 'node:path';
import { compile } from '@mdx-js/mdx';
import { toEstree } from 'hast-util-to-estree';
import { sanitize } from 'hast-util-sanitize';
import { toHtml } from 'hast-util-to-html';
import { h } from 'hastscript';
import type { Plugin } from 'vite';

import { INLINE_TAG, type BlockProp, type DocsPart } from '../src/shared/contracts.ts';

/** A node of MDX's tree: Markdown as HTML elements (hast), and MDX's own nodes among them. */
type Node = { type: string; position?: { start: { line: number } }; children?: Node[]; [key: string]: any };
type Resolve = (source: string, importer: string) => Promise<string | undefined>;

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
 * A part of the tree as HTML for the manager. Only what Markdown can say gets through: a link to
 * `javascript:` would be the author's code running in the manager, one click later.
 */
const html = (node: Node): string => toHtml(sanitize(node as never));

const AUTHORED = new Set(['mdxJsxFlowElement', 'mdxJsxTextElement', 'mdxFlowExpression', 'mdxTextExpression']);
const some = (node: Node, test: (node: Node) => boolean): boolean => test(node) || (node.children ?? []).some((child) => some(child, test));
const each = (node: Node, visit: (node: Node) => void): void => (visit(node), node.children?.forEach((child) => each(child, visit)));
/** A comment, `{/* … *\/}`: an expression with nothing in it. */
const isComment = (node: Node) => (node.type === 'mdxFlowExpression' || node.type === 'mdxTextExpression') && node.data?.estree?.body.length === 0;
/** Where a name in JavaScript refers to nothing: it is the name of a property, of a prop, or what an import or export is called on the other side. */
const NOT_A_REFERENCE: Record<string, string> = { MemberExpression: 'property', JSXMemberExpression: 'property', Property: 'key', MethodDefinition: 'key', PropertyDefinition: 'key', JSXAttribute: 'name', ImportSpecifier: 'imported', ExportSpecifier: 'exported' };
/** The first name a piece of JavaScript refers to for which `test` holds, as an identifier or as an element. */
const named = (code: unknown, test: (name: string) => boolean): string | undefined => {
  if (typeof code !== 'object' || code === null) return;
  const { type, name, computed } = code as { type?: string; name?: unknown; computed?: boolean };
  if ((type === 'Identifier' || type === 'JSXIdentifier') && typeof name === 'string' && test(name)) return name;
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
  const written = (attribute: Node) => attribute.type === 'mdxJsxAttribute' && (attribute.value == null || typeof attribute.value === 'string') && !(attribute.name.toLowerCase() in {});
  const isHtml = (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') && /^[a-z][a-z0-9]*$/.test(node.name ?? '') && (node.attributes as Node[]).every(written);
  if (node.type !== 'element' && !isHtml) return;
  const children = (node.children ?? []).map(asHtml);
  if (!children.every((child) => child !== undefined)) return;
  if (node.type === 'element') return { ...node, children };
  // The element as HTML's own tools make it of a name and attributes: a class is a list of names, `colspan` a number.
  const element = h(node.name, Object.fromEntries((node.attributes as Node[]).map((attribute) => [attribute.name, attribute.value ?? true])));
  return { ...element, children, position: node.position };
};
/** A tree with its written-out HTML as the elements it stands for, where that is all it is. */
const withHtml = (node: Node): Node => {
  if (node.type !== 'element' && node.type !== 'root') {
    const element = node.type.startsWith('mdxJsx') ? asHtml(node) : undefined;
    return element && toHtml(element as never) === html(element) ? element : node;
  }
  return { ...node, children: node.children?.map(withHtml) };
};

class NotData extends Error {}

/** `const <name> = () => <div class="turbobook-inline">…nodes…</div>`, as a node of the tree, for the compiler to write. */
const component = (name: string, nodes: Node[]): Node => {
  const piece = { type: 'element', tagName: 'div', properties: { className: [PIECE] }, children: nodes };
  const { expression } = toEstree({ type: 'root', children: [piece] } as never).body.at(-1) as unknown as { expression: unknown };
  const arrow = { type: 'ArrowFunctionExpression', params: [], expression: true, async: false, generator: false, body: expression };
  const declaration = { type: 'VariableDeclaration', kind: 'const', declarations: [{ type: 'VariableDeclarator', id: { type: 'Identifier', name }, init: arrow }] };
  return { type: 'mdxjsEsm', value: '', data: { estree: { type: 'Program', sourceType: 'module', body: [declaration] } } };
};

/** The one plugin. `blocks`: the blocks modules of the addons, as files. */
function split({ file, blocks, resolve, out }: { file: string; blocks: string[]; resolve: Resolve; out: Omit<Split, 'code'> }) {
  return async (tree: Node) => {
    // A comment is no part of the page, wherever it stands.
    each(tree, (node) => void (node.children &&= node.children.filter((child) => !isComment(child))));
    tree.children = withHtml(tree).children;

    // What the file imports. An import from a blocks module is not for a story page: it goes.
    const imported = new Map<string, { file: string; name: string; block: boolean }>();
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
        const from = ((await resolve(source, file)) ?? (source.startsWith('.') ? path.resolve(path.dirname(file), source) : source)).replace(/\?.*$/, '');
        const block = blocks.includes(from);
        for (const specifier of statement.specifiers as Node[]) {
          const name = specifier.type === 'ImportDefaultSpecifier' ? 'default' : specifier.type === 'ImportNamespaceSpecifier' ? '*' : (specifier.imported.name ?? specifier.imported.value);
          imported.set(specifier.local.name, { file: from, name, block });
        }
        if (!block) kept.push(statement);
      }
      data.estree.body = kept;
    }

    /** The block an element is, if it is one: `<Canvas>`, or `<Blocks.Canvas>` of a module imported whole. */
    const blockOf = (node: Node): string | undefined => {
      if ((node.type !== 'mdxJsxFlowElement' && node.type !== 'mdxJsxTextElement') || !node.name) return;
      const [head, ...rest] = (node.name as string).split('.');
      const from = imported.get(head);
      if (from?.block) return from.name === '*' ? rest.join('.') : from.name;
    };
    /** A block somewhere in a piece that is not one itself: as an element, or in the JavaScript of an expression or a prop. */
    const blockIn = (node: Node): { name: string; line?: number } | undefined => {
      const isBlock = (name: string) => imported.get(name)?.block === true;
      const name = blockOf(node) !== undefined ? (node.name as string) : (named(node.data?.estree, isBlock) ?? named((node.attributes as Node[] | undefined)?.map((attribute) => attribute.value?.data?.estree ?? attribute.data?.estree), isBlock));
      if (name) return { name, line: node.position?.start.line };
      for (const child of node.children ?? []) {
        const found = blockIn(child);
        if (found) return found;
      }
    };
    const misplaced = ({ name, line }: { name: string; line?: number }): DocsPart => ({
      type: 'problem',
      message: `<${name}> on line ${line ?? 0} is inside something else. A block is drawn by the manager, so it stands on its own in the file: not inside your own JSX, which runs on a story page, and not inside a sentence, a list or a quote.`,
    });

    /** An expression as data: a literal, or something the file imports, as a reference. */
    const data = (node: Node): BlockProp => {
      switch (node.type) {
        case 'Literal':
          if (node.value === null || ['string', 'number', 'boolean'].includes(typeof node.value)) return node.value;
          break;
        case 'TemplateLiteral':
          if (node.expressions.length === 0) return node.quasis[0].value.cooked;
          break;
        case 'UnaryExpression':
          if (node.operator === '-' && node.argument.type === 'Literal' && typeof node.argument.value === 'number') return -node.argument.value;
          break;
        case 'ArrayExpression':
          return node.elements.map((element: Node | null) => data(element ?? { type: 'Hole' }));
        case 'ObjectExpression':
          return Object.fromEntries(
            node.properties.map((property: Node) => {
              if (property.type !== 'Property' || property.computed) throw new NotData();
              return [property.key.name ?? property.key.value, data(property.value)];
            }),
          );
        case 'Identifier': {
          const from = imported.get(node.name);
          if (from && !from.block) return { $import: { file: from.file, name: from.name } };
          break;
        }
        case 'MemberExpression': {
          const from = node.object.type === 'Identifier' && !node.computed && imported.get(node.object.name);
          if (from && from.name === '*' && !from.block) return { $import: { file: from.file, name: node.property.name } };
          break;
        }
      }
      throw new NotData();
    };

    const block = (node: Node, name: string): DocsPart => {
      const line = node.position?.start.line ?? 0;
      const problem = (what: string): DocsPart => ({ type: 'problem', message: `<${node.name}> on line ${line}: ${what} A block is drawn by the manager, from data, and none of this file runs there.` });
      if (some({ type: 'root', children: node.children }, (child) => child.type !== 'root' && !(child.type === 'text' && !child.value.trim()))) return problem('it has something inside it.');
      const props: Record<string, BlockProp> = {};
      for (const attribute of node.attributes as Node[]) {
        if (attribute.type !== 'mdxJsxAttribute') return problem('its props are spread.');
        try {
          props[attribute.name] = attribute.value == null ? true : typeof attribute.value === 'string' ? attribute.value : data(attribute.value.data.estree.body[0].expression);
        } catch (error) {
          if (!(error instanceof NotData)) throw error;
          return problem(`its prop \`${attribute.name}\` is \`${attribute.value.value}\`, which is neither a literal nor something this file imports.`);
        }
      }
      return { type: 'block', name, props, line };
    };

    const pieces: Node[][] = [];
    let last: 'prose' | 'inline' | undefined;
    for (const node of tree.children!) {
      // Module code and the line ends between two pieces are no part of the page. A component of the
      // author's that is written there cannot hold a block either.
      if (node.type === 'mdxjsEsm') {
        const inside = blockIn(node);
        if (inside) out.parts.push(misplaced(inside));
        continue;
      }
      if (node.type === 'text' && !node.value.trim()) continue;
      const line = node.position?.start.line ?? 0;
      const name = blockOf(node);
      const inside = name === undefined || node.type !== 'mdxJsxFlowElement' ? blockIn(node) : undefined;
      if (name !== undefined && node.type === 'mdxJsxFlowElement') {
        out.parts.push(block(node, name));
        last = undefined;
      } else if (inside) {
        out.parts.push(misplaced(inside));
        last = undefined;
      } else if (some(node, (inner) => AUTHORED.has(inner.type))) {
        // The author's own code. Markdown around it (the sentence it is in) goes with it, and
        // neighbouring pieces are one story, so one frame.
        if (node.type === 'element') out.warnings.push(`line ${line}: there is JSX inside Markdown here, so the whole ${node.tagName === 'p' ? 'paragraph' : `<${node.tagName}>`} is the author's own code: it is shown in a frame, which costs a story page.`);
        each(node, (child) => {
          if (child.type === 'element') child.properties = { ...child.properties, className: [...(child.properties?.className ?? []), MADE] };
        });
        if (last === 'inline') pieces.at(-1)!.push(node);
        else {
          pieces.push([node]);
          out.inline.push(line);
          out.parts.push({ type: 'inline', n: pieces.length });
        }
        last = 'inline';
      } else {
        const before = out.parts.at(-1);
        if (last === 'prose' && before?.type === 'prose') before.html += `\n${html(node)}`;
        else out.parts.push({ type: 'prose', html: html(node) });
        last = 'prose';
      }
    }
    tree.children = [...esm, ...pieces.map((nodes, i) => component(`__inline${i + 1}`, nodes))];
  };
}

/**
 * Splits an MDX file. `file` is where it is (its imports are resolved from there), `blocks` the
 * blocks modules of the addons, as files.
 */
export async function splitMdx(source: string, file: string, { blocks, resolve, jsxImportSource }: { blocks: string[]; resolve: Resolve; jsxImportSource?: string }): Promise<Split> {
  const out: Omit<Split, 'code'> = { parts: [], inline: [], warnings: [] };
  const compiled = await compile({ value: source, path: file }, { jsxImportSource, rehypePlugins: [[split, { file, blocks, resolve, out }]] });
  return { ...out, code: String(compiled) };
}

/** Markdown as the HTML it stands for, the way the prose of a docs page is made. HTML written in the text is left out. */
export async function markdown(text: string): Promise<string> {
  let made = '';
  await compile(text, { format: 'md', rehypePlugins: [() => (tree: Node) => void ((made = html(tree)), (tree.children = []))] });
  return made;
}

/**
 * An MDX file in the user's own graph: the module a story page loads. It is a story file. Each
 * piece of the author's JSX is a story of the project's preview file, so it gets the app's renderer,
 * its styles and the preview file's decorators like any story, and nothing of it is special to a
 * story page. The JSX is the renderer's: it is compiled against the renderer's package
 * (`@turbobook/vue/jsx-runtime`). `Inline<n>` is the export the index names (`contracts.ts`).
 */
export function mdxStories(options: () => Promise<{ blocks: string[]; preview?: string; jsxImportSource?: string; isDocsPage: (file: string) => boolean }>): Plugin {
  return {
    name: 'turbobook:mdx',
    enforce: 'pre',
    transform: {
      filter: { id: /\.mdx$/ },
      async handler(source, id) {
        const { blocks, preview, jsxImportSource, isDocsPage } = await options();
        // An MDX file that is no docs page is the app's own, for whatever the app reads MDX with.
        if (!isDocsPage(id)) return;
        const { code, inline } = await splitMdx(source, id, { blocks, jsxImportSource, resolve: async (specifier, importer) => (await this.resolve(specifier, importer))?.id });
        if (inline.length === 0) return { code, map: null };
        if (!preview) this.error(`${id} has JSX of its own, which is shown as a story, and a story is made with the project's preview file. There is no .turbobook/preview file.`);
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
