// A docs page that is a story file: `*.docs.ts` or `*.docs.tsx`. Its stories are CSF like any
// other's, and the doc comment above its meta is the page, in Markdown. This reads that comment.
//
//   @canvas {@link Sending}       on a line of its own: a block, here the story in a canvas
//   {@link Sending}               in a sentence: a link to the story, under its name
//   {@link Sending while it goes} or under these words
//
// A name in a link is what TypeScript takes it for, so the editor follows it and a rename changes
// it: something the file exports, or something it imports. Nothing of the file runs to find out.
// What comes out is what an MDX file is split into (`DocsPart`), so there is one way a page is made.
import type { DocsPart, ImportRef } from '../src/shared/contracts.ts';
import { each, readMarkdown, type Node } from './mdx.ts';

/** The blocks a comment can have: those that take a story and nothing else. A page that needs more is an MDX file. */
const BLOCKS: Record<string, string> = { canvas: 'Canvas', story: 'Story', controls: 'Controls' };
/** A line that is a block: `@canvas {@link Sending}`. */
const BLOCK = /^@(\w+)\s+\{@link\s+([^\s|}]+)\s*\}$/;
const MEANT = new RegExp(`^@(${Object.keys(BLOCKS).join('|')})(\\s|$)`);
/** `{@link Name}`, `{@link Name some words}` and `{@link Name | some words}`, as TypeScript reads them. */
const LINK = /\{@link\s+([^\s|}]+)(?:\s*\|)?\s*([^}]*)\}/;

/**
 * The parts of a page. `line` is the line of the file the comment starts on. `find` says what a
 * name of the file refers to, if to anything.
 */
export async function splitComment(
  text: string,
  { line: start, find }: { line: number; find: (name: string) => ImportRef | undefined },
): Promise<DocsPart[]> {
  const parts: DocsPart[] = [];
  const problem = (message: string) => void parts.push({ type: 'problem', message });
  const lineOf = (node: Node) => start + (node.position?.start.line ?? 1) - 1;
  const unknown = (name: string, line: number) =>
    problem(
      `{@link ${name}} on line ${line}: this file has no story of that name, and no import of it that leads to a file.`,
    );

  /** A line that is a block, or was meant to be one. A paragraph can have both blocks and words. */
  const blockOf = (nodes: Node[]) => {
    const [only, ...more] = nodes.filter((node) => node.tagName !== 'br');
    if (only?.type !== 'text') return;
    const text = more.length === 0 ? only.value.trim() : `${only.value.trim()} …`;
    return BLOCK.test(text) || MEANT.test(text) ? { text, line: lineOf(only) } : undefined;
  };
  /** What is in a paragraph, line by line, as it is in the file. */
  const linesOf = (node: Node) => {
    const lines: Node[][] = [[]];
    for (const child of node.children ?? []) {
      if (child.type !== 'text') {
        lines.at(-1)!.push(child);
        continue;
      }
      child.value.split('\n').forEach((value: string, i: number) => {
        if (i > 0) lines.push([]);
        const point = { line: (child.position?.start.line ?? 1) + i, column: 1 };
        if (value) lines.at(-1)!.push({ ...child, value, position: { start: point, end: point } });
      });
    }
    return lines;
  };
  const block = (text: string, line: number) => {
    const [, tag, name] = BLOCK.exec(text) ?? [];
    if (!tag)
      return problem(
        `"${text}" on line ${line}: a block is a line of its own, and names one story: \`@canvas {@link Sending}\`.`,
      );
    if (!Object.hasOwn(BLOCKS, tag))
      return problem(
        `@${tag} on line ${line}: there is no such block. There are ${Object.keys(BLOCKS)
          .map((name) => `@${name}`)
          .join(', ')}.`,
      );
    const of = find(name);
    if (!of) return unknown(name, line);
    parts.push({ type: 'block', name: BLOCKS[tag], props: { of }, line });
  };

  const prose = (node: Node, htmlOf: (node: Node, finish: (tree: Node) => void) => string) => {
    const before = parts.at(-1);
    const part = before?.type === 'prose' ? before : { type: 'prose' as const, html: '' };
    const links = [...(part.links ?? [])];
    const wrong: (() => void)[] = [];
    // The links are the server's own, so they are made of what the sanitiser left: a name becomes the
    // number of its link, and what that leads to is known once every file has been read.
    const linked = (parent: Node) => {
      if (['a', 'code', 'pre'].includes(parent.tagName)) return;
      parent.children = parent.children?.flatMap((child): Node[] => {
        if (child.type !== 'text') return (linked(child), [child]);
        const made: Node[] = [];
        let rest: string = child.value;
        let line = lineOf(child);
        for (let match = LINK.exec(rest); match; match = LINK.exec(rest)) {
          const [whole, name, words] = match;
          const at = line + rest.slice(0, match.index).split('\n').length - 1;
          const of = find(name);
          made.push({ type: 'text', value: rest.slice(0, match.index) });
          if (of) {
            made.push({
              type: 'element',
              tagName: 'a',
              properties: { dataLink: links.push({ of, name, line: at }) - 1 },
              children: words.trim() ? [{ type: 'text', value: words.trim() }] : [],
            });
          } else {
            made.push({
              type: 'element',
              tagName: 'code',
              children: [{ type: 'text', value: name }],
            });
            wrong.push(() => unknown(name, at));
          }
          line = at + whole.split('\n').length - 1;
          rest = rest.slice(match.index + whole.length);
        }
        if (rest.includes('{@link'))
          wrong.push(() =>
            problem(
              `The {@link} on line ${line + rest.slice(0, rest.indexOf('{@link')).split('\n').length - 1} is not one that can be read. It is \`{@link Name}\` or \`{@link Name plain words}\`, with a name of this file. A link to a web page is Markdown's: \`[its text](https://…)\`.`,
            ),
          );
        return [...made, { type: 'text', value: rest }];
      });
    };
    part.html += htmlOf(node, linked);
    if (links.length > 0) part.links = links;
    if (part !== before) parts.push(part);
    for (const say of wrong) say();
  };

  await readMarkdown(text, (tree, htmlOf) => {
    for (const node of tree.children!) {
      // The line end between two pieces: part of the prose they stand in, and nothing else.
      if (node.type === 'text' && !node.value.trim()) {
        const before = parts.at(-1);
        if (before?.type === 'prose') before.html += node.value;
        continue;
      }
      if (node.tagName !== 'p') {
        prose(node, htmlOf);
        each(node, (child) => {
          // The items of a list without blank lines have no paragraphs, and a cell never has.
          if (!['p', 'li', 'td'].includes(child.tagName)) return;
          for (const line of linesOf(child)) {
            const inside = blockOf(line);
            if (inside)
              problem(
                `"${inside.text}" on line ${inside.line} is inside something else. A block stands on its own: not inside a list, a quote or a table.`,
              );
          }
        });
        continue;
      }
      // The words of a paragraph up to a block, and those after it, are each a paragraph.
      let words: Node[] = [];
      const flush = () => {
        if (words.length > 0) prose({ ...node, children: words }, htmlOf);
        words = [];
      };
      for (const line of linesOf(node)) {
        const found = blockOf(line);
        if (found) {
          flush();
          block(found.text, found.line);
          continue;
        }
        // One text again where the line ends in it, because a link can go on over the end of a line.
        const last = words.at(-1);
        const [first, ...rest] = line;
        if (last?.type === 'text' && first?.type === 'text')
          words.splice(-1, 1, { ...last, value: `${last.value}\n${first.value}` }, ...rest);
        else words.push(...(last ? [{ type: 'text', value: '\n' }] : []), ...line);
      }
      flush();
    }
  });
  return parts.map((part) => (part.type === 'prose' ? { ...part, html: part.html.trim() } : part));
}
