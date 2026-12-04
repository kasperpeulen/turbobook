// A hand-written docs page is read as data: a strict subset of markdown, parsed on the server into
// blocks the manager renders with its own components. Nothing the author writes is ever executed.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { DocsEntry } from './story-index.ts';

export type Inline = string | { type: 'code' | 'strong' | 'em'; text: string } | { type: 'link'; text: string; href: string };
export type Block =
  | { type: 'heading'; level: number; content: Inline[] }
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'list'; items: Inline[][] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'story'; id: string }
  | { type: 'props'; of: string };

const toId = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function inline(text: string): Inline[] {
  const parts: Inline[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1]) parts.push({ type: 'code', text: match[1] });
    else if (match[2]) parts.push({ type: 'strong', text: match[2] });
    else if (match[3]) parts.push({ type: 'em', text: match[3] });
    else parts.push({ type: 'link', text: match[4], href: match[5] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function parseMarkdown(source: string): { title?: string; blocks: Block[] } {
  const blocks: Block[] = [];
  let title: string | undefined;
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const meta = /^<!--\s*title:\s*(.+?)\s*-->$/.exec(line);
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const embed = /^<(Story|Props)\s+(?:id|of)="([^"]+)"\s*\/>$/.exec(line.trim());
    if (meta) {
      title = meta[1];
    } else if (line.startsWith('```')) {
      const end = lines.indexOf('```', i + 1);
      blocks.push({ type: 'code', lang: line.slice(3).trim(), text: lines.slice(i + 1, end === -1 ? undefined : end).join('\n') });
      i = end === -1 ? lines.length : end;
    } else if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, content: inline(heading[2]) });
    } else if (embed) {
      blocks.push(embed[1] === 'Story' ? { type: 'story', id: embed[2] } : { type: 'props', of: embed[2] });
    } else if (/^[-*]\s+/.test(line)) {
      const items: Inline[][] = [];
      for (; i < lines.length && /^[-*]\s+/.test(lines[i]); i++) items.push(inline(lines[i].replace(/^[-*]\s+/, '')));
      i--;
      blocks.push({ type: 'list', items });
    } else if (line.trim()) {
      const text: string[] = [];
      for (; i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|[-*]\s|<(Story|Props)\s)/.test(lines[i]); i++) text.push(lines[i].trim());
      i--;
      blocks.push({ type: 'paragraph', content: inline(text.join(' ')) });
    }
  }
  return { title, blocks };
}

export async function parseDocsPage(file: string, root: string): Promise<DocsEntry> {
  const { title, blocks } = parseMarkdown(await readFile(file, 'utf8'));
  const importPath = `/${path.relative(root, file).split(path.sep).join('/')}`;
  const pageTitle = title ?? path.basename(file).replace(/\.docs\.md$/, '');
  return { type: 'docs', id: `${toId(pageTitle)}--docs`, title: pageTitle, name: pageTitle.split('/').at(-1)!, importPath, tags: [], blocks };
}
