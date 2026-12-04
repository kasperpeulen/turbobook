// What a static build weighs, and where the weight is.
// Usage: node tools/build-size.mjs <dir> [page]     e.g. generated/large/storybook-static story/actions-widget001--default/controls
// Prints JSON: the folder by kind of file (files, bytes, gzip bytes), one page by part, and what
// the folder would be with one page per story (the first panel only), from the same files.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const [dir, pageArg] = process.argv.slice(2);
const gzip = (content) => gzipSync(content, { level: 6 }).length;

// ───────── The folder ─────────
const files = readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));

/** The kind of a file, from where it is. A page of a story is named with its panel. */
function kindOf(file) {
  const parts = file.split(path.sep);
  if (parts[0] === 'story' && parts.length === 4) return `page: story, ${parts[2]}`;
  if (parts[0] === 'story') return 'redirect: story without a panel';
  if (parts[0] === 'docs') return 'page: docs';
  if (parts[0] === 'api') return parts.length > 2 ? `answer: ${parts[1]}` : 'answer: shared by every page';
  if (file.endsWith('.map')) return 'source maps of the story pages';
  if (parts[0] === 'preview') return file.endsWith('.html') ? 'story page: html' : 'story page: entry';
  // The manager's own and the story pages' are in one folder.
  if (parts[0] === 'assets') return file.endsWith('.woff2') ? 'fonts' : 'scripts and styles';
  if (file.endsWith('.html')) return 'page: other';
  return 'other';
}

const kinds = {};
const total = { files: 0, bytes: 0, gzip: 0, blocks: 0 };
const panels = new Set();
for (const file of files) {
  const content = readFileSync(path.join(dir, file));
  const kind = kindOf(file);
  if (kind.startsWith('page: story, ')) panels.add(kind.slice('page: story, '.length));
  const row = (kinds[kind] ??= { files: 0, bytes: 0, gzip: 0 });
  const zipped = gzip(content);
  for (const sum of [row, total]) {
    sum.files++;
    sum.bytes += content.length;
    sum.gzip += zipped;
  }
  // What it takes on this disk: a file takes whole blocks.
  total.blocks += statSync(path.join(dir, file)).blocks * 512;
}

// ───────── One page per story ─────────
// The same build, with only the first panel's page of every story, and no redirect to it.
const redirect = files.find((file) => kindOf(file).startsWith('redirect'));
const first = redirect ? /url=[^"]*\/([^/"]+)"/.exec(readFileSync(path.join(dir, redirect), 'utf8'))?.[1] : [...panels][0];
const dropped = Object.entries(kinds).filter(([kind]) => (kind.startsWith('page: story, ') && kind !== `page: story, ${first}`) || kind.startsWith('redirect'));
const onePagePerStory = { files: total.files, bytes: total.bytes, gzip: total.gzip };
for (const [, row] of dropped) for (const key of ['files', 'bytes', 'gzip']) onePagePerStory[key] -= row[key];

// ───────── One page ─────────
const pageFile = path.join(dir, pageArg ?? files.find((file) => kindOf(file).startsWith('page: story, ')).replace(/index\.html$/, ''), 'index.html');
const html = readFileSync(pageFile, 'utf8');

/** The parts of a page, in the order they stand in it: each starts where its mark is found. */
const marks = [
  ['head', '<!DOCTYPE'],
  ['sidebar: brand, search, menus', '<body'],
  ['sidebar: the rows', '<div id="storybook-explorer-tree"'],
  ['sidebar: what follows the rows', '<script id="sb-tree-placed"'],
  ['toolbar', '<main class="sb-main"'],
  ['page: canvas', '<div class="sb-page"'],
  ['page: panel tabs', '<section class="sb-panel"'],
  ['page: the open panel', '<div class="min-h-0 flex-1 overflow-auto"'],
  ['bar of the narrow layout', '<div class="sb-bar"'],
  ['script: what the page was made with (window.__sb)', '<script>window.__sb='],
  ['script: the entry', '<script type="module"'],
  ['script: data for hydration', '<script data-tsr-stream-part'],
];
const found = marks.map(([name, mark]) => [name, html.indexOf(mark)]).filter(([, at]) => at >= 0);
const parts = {};
found.forEach(([name, at], index) => (parts[name] = Buffer.byteLength(html.slice(at, found[index + 1]?.[1] ?? html.length))));

// The data, by answer. On `main` before this an answer was a record of TanStack Query; now it is
// under its address. The root's rows were loader data.
const data = html.slice(html.indexOf('<script data-tsr-stream-part'));
const answers = {};
const cut = (name, from, to) => from >= 0 && (answers[name] = Buffer.byteLength(data.slice(from, to < 0 ? data.length : to)));
const records = [...data.matchAll(/\{dehydratedAt:/g)].map((match) => match.index);
if (records.length > 0) {
  cut('loader data of the root (the rows the page shows)', data.indexOf('l:$R'), data.indexOf('},ssr:'));
  records.forEach((at, index) => {
    const end = records[index + 1] ?? data.indexOf('stream:$R');
    const key = /queryHash:"\[(.*?)\]"/.exec(data.slice(at, end))?.[1].replace(/\\"/g, '').replace(/,/g, '/');
    cut(`answer: ${key}`, at, end);
  });
  cut('stream of answers (unused)', data.indexOf('stream:$R'), data.indexOf('</script>', data.indexOf('stream:$R')));
} else {
  const keys = [...data.matchAll(/"([\w-]+(?:\/[\w-]+)*)":\$R\[\d+\]=/g)].filter((match) => match.index > data.indexOf('answers:'));
  keys.forEach((match, index) => cut(`answer: ${match[1]}`, match.index, keys[index + 1]?.index ?? data.indexOf('</script>')));
}

const markup = html.slice(0, html.indexOf('<script>window.__sb='));
const sum = (pattern) => [...markup.matchAll(pattern)].reduce((bytes, match) => bytes + Buffer.byteLength(match[0]), 0);

console.log(
  JSON.stringify(
    {
      dir,
      folder: { ...total, kinds: Object.fromEntries(Object.entries(kinds).sort(([, a], [, b]) => b.bytes - a.bytes)) },
      onePagePerStory: { panel: first, ...onePagePerStory },
      page: {
        file: path.relative(dir, pageFile),
        bytes: Buffer.byteLength(html),
        gzip: gzip(html),
        parts,
        dataByAnswer: answers,
        // Across the parts above.
        markup: { bytes: Buffer.byteLength(markup), classAttributes: sum(/ class="[^"]*"/g), inlineIcons: sum(/<svg[\s\S]*?<\/svg>/g), preloads: sum(/<link rel="(?:preload|modulepreload)"[^>]*>/g) },
      },
    },
    null,
    2,
  ),
);
