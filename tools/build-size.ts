// What a static build weighs, and where the weight is.
// Usage: node tools/build-size.ts <dir> [page]     e.g. generated/large/turbobook-static story/actions-widget001--default
// Prints JSON: the folder by kind of file (files, bytes, gzip bytes), and one page of a story by part.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

type Sum = { files: number; bytes: number; gzip: number };

const [dir, pageArg] = process.argv.slice(2);
if (!dir) throw new Error('Usage: node tools/build-size.ts <dir> [page]');
const gzip = (content: Buffer | string) => gzipSync(content, { level: 6 }).length;
const size = (text: string) => Buffer.byteLength(text);

// ───────── The folder ─────────

const files = readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));

/** The kind of a file, from where it is in the folder. */
function kindOf(file: string): string {
  const parts = file.split(path.sep);
  if (parts[0] === 'story') return 'page: story';
  if (parts[0] === 'docs') return 'page: docs';
  if (parts[0] === 'api')
    return parts.length > 2 ? `answer: ${parts[1]}` : `answer: ${parts[1]}, shared by every page`;
  if (parts[0] === 'preview' && file.endsWith('.html')) return 'story page: html';
  if (file.endsWith('.map')) return 'story page: source maps';
  if (parts[0] === 'preview') return 'story page: scripts and styles';
  if (parts[0] === 'assets') return `manager: ${path.extname(file).slice(1)}`;
  if (file.endsWith('.html')) return 'page: other';
  return 'other';
}

const kinds: Record<string, Sum> = {};
const total = { files: 0, bytes: 0, gzip: 0, onDisk: 0 };
for (const file of files) {
  const content = readFileSync(path.join(dir, file));
  const row = (kinds[kindOf(file)] ??= { files: 0, bytes: 0, gzip: 0 });
  const zipped = gzip(content);
  for (const sum of [row, total]) {
    sum.files++;
    sum.bytes += content.length;
    sum.gzip += zipped;
  }
  // What it takes on this disk: a file takes whole blocks.
  total.onDisk += statSync(path.join(dir, file)).blocks * 512;
}

// ───────── One page ─────────

const first = files.find((file) => kindOf(file) === 'page: story');
if (!pageArg && !first) throw new Error(`${dir} has no page of a story.`);
const pageFile = path.join(dir, pageArg ?? path.dirname(first!), 'index.html');
const html = readFileSync(pageFile, 'utf8');

/** The parts of a page, in the order they stand in it: each starts where its mark is found. */
const marks: [name: string, mark: string][] = [
  ['head', '<!DOCTYPE'],
  ['sidebar: brand, search, menus', '<body'],
  ['sidebar: the rows', '<div id="turbobook-explorer-tree"'],
  ['sidebar: what follows the rows', '<script id="turbobook-tree-placed"'],
  ['sidebar: the test widget', '<div class="turbobook-tests-foot"'],
  ['toolbar', '<main class="turbobook-main"'],
  ['page: canvas', '<div class="turbobook-page"'],
  ['page: panel tabs', '<section class="turbobook-panel"'],
  ['page: the open panel', '<div class="relative min-h-0 flex-1 overflow-auto"'],
  ['bar of the narrow layout', '<div class="turbobook-bar"'],
  ['script: what the page was made with (window.__turbobook)', '<script>window.__turbobook='],
  ['script: the entry', '<script type="module"'],
  ['script: the answers the page was rendered from', '<script data-tsr-stream-part'],
];
const found = marks
  .map(([name, mark]): [string, number] => [name, html.indexOf(mark)])
  .filter(([, at]) => at >= 0);
const parts = Object.fromEntries(
  found.map(([name, at], index) => [
    name,
    size(html.slice(at, found[index + 1]?.[1] ?? html.length)),
  ]),
);

// The answers, each a record of TanStack Query, and what the root's loader returned.
const data = html.slice(html.indexOf('<script data-tsr-stream-part'));
const answers: Record<string, number> = {};
const records = [...data.matchAll(/\{dehydratedAt:/g)].map((match) => match.index);
records.forEach((at, index) => {
  const record = data.slice(at, records[index + 1] ?? data.indexOf('</script>', at));
  const key = /queryHash:"\[(.*?)\]"/.exec(record)?.[1].replace(/\\"/g, '').replace(/,/g, '/');
  answers[`answer: ${key}`] = size(record);
});
if (records.length > 0)
  answers['before the first answer: the routes, and what their loaders returned'] = size(
    data.slice(0, records[0]),
  );

const markup = html.slice(0, html.indexOf('<script>window.__turbobook='));
const sum = (pattern: RegExp) =>
  [...markup.matchAll(pattern)].reduce((bytes, match) => bytes + size(match[0]), 0);

console.log(
  JSON.stringify(
    {
      dir,
      folder: {
        ...total,
        kinds: Object.fromEntries(Object.entries(kinds).sort(([, a], [, b]) => b.bytes - a.bytes)),
      },
      page: {
        file: path.relative(dir, pageFile),
        bytes: size(html),
        gzip: gzip(html),
        parts,
        answers,
        // Across the parts above.
        markup: {
          bytes: size(markup),
          classAttributes: sum(/ class="[^"]*"/g),
          inlineIcons: sum(/<svg[\s\S]*?<\/svg>/g),
          preloads: sum(/<link rel="(?:preload|modulepreload)"[^>]*>/g),
        },
      },
    },
    null,
    2,
  ),
);
