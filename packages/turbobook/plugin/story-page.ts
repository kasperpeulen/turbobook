// A story is a page, and this serves it: `<base>/preview/<story id>/` and, next to it, `entry.js`.
//
// The page is the same for every story: a root element and one script (`src/preview/page.ts`). The
// script reads the story from the page's URL and imports `entry.js` from there, whose default export
// is the story. So a page can show another story without being told where its code is, and the page
// of one story is the fallback for every way of switching in place that does not work.
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

import type { Rolldown, ViteDevServer } from 'vite';

import { EARLY_FAILURES } from '../src/preview/fail.ts';
import { STYLE } from '../src/preview/style.ts';
import type { ServerApi, StoryEntry } from '../src/shared/server-api.ts';
import { createImportClosure } from './preload.ts';

const preview = path.join(import.meta.dirname, '../src/preview');
/** The page's own script. */
export const PAGE_SCRIPT = path.join(preview, 'page.ts');
/** The page's first script, inline: it reports what fails before the page's own script runs. */
const FAIL_SCRIPT = EARLY_FAILURES;

const ENTRY_ID = '\0turbobook:entry:';
const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function storyPage(story: StoryEntry, script: string, head: string[]) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(`${story.title} / ${story.name}`)}</title>
<link rel="icon" href="data:,">
<style>${STYLE}</style>
<script>${FAIL_SCRIPT}</script>
${head.join('\n')}
</head>
<body>
<div id="turbobook-root"></div>
<pre id="turbobook-error" hidden></pre>
<script type="module" src="${escape(script)}"></script>
</body>
</html>`;
}

const aboutStory = (story: StoryEntry) => `export const title = ${JSON.stringify(story.title)};
export const name = ${JSON.stringify(story.name)};
`;
const entryModule = (story: StoryEntry, file: string) =>
  `export { ${story.exportName} as default } from ${JSON.stringify(file)};
${aboutStory(story)}`;

// ───────────────────────────── dev ─────────────────────────────

/** In dev `entry.js` is a module of the user's Vite, under its own URL. This is its id there. */
export function entryId(base: string, source: string) {
  const match =
    source.startsWith(`${base}/preview/`) &&
    /^([^/]+)\/entry\.js$/.exec(source.slice(`${base}/preview/`.length));
  return match ? `${ENTRY_ID}${decodeURIComponent(match[1])}` : undefined;
}

/**
 * The source of that module. It accepts its own hot updates: a change to the story's file or to the
 * preview file ends here, and the page runs the story again instead of loading again.
 */
export async function loadEntry(
  api: ServerApi,
  id: string,
  codeOf: (importPath: string) => string = (importPath) => importPath,
) {
  if (!id.startsWith(ENTRY_ID)) return;
  const storyId = id.slice(ENTRY_ID.length);
  const story = (await api.index()).entries.get(storyId);
  if (story?.type !== 'story') throw new Error(`There is no story "${storyId}".`);
  return `${entryModule(story, codeOf(story.importPath))}import { hot } from ${JSON.stringify(PAGE_SCRIPT)};
if (import.meta.hot) import.meta.hot.accept((next) => next && hot(${JSON.stringify(storyId)}, next));
`;
}

/** Answers `<base>/preview/…` in dev. `pathname` is the part after the base. */
export function createStoryPages(server: ViteDevServer, base: string, api: ServerApi) {
  const importsOf = createImportClosure(server.environments.client);
  // The URL Vite itself gives the script when a module imports it (`entry.js` does): from the
  // project's root when the script is inside it, as it is in a project that has this package in
  // its `node_modules`. Under any other URL the browser would load the script a second time, and
  // run every story twice.
  const { root } = server.config;
  const script = PAGE_SCRIPT.startsWith(`${root}/`)
    ? PAGE_SCRIPT.slice(root.length)
    : `/@fs${PAGE_SCRIPT}`;

  return async (pathname: string, req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const match = /^\/preview\/([^/]+)\/?$/.exec(pathname);
    // `entry.js` goes on to Vite, which finds it through `entryId`.
    if (!match) return next();
    const story = (await api.index()).entries.get(decodeURIComponent(match[1]));
    if (story?.type !== 'story')
      return void res
        .writeHead(404, { 'content-type': 'text/plain' })
        .end(`There is no story "${match[1]}".`);
    // Every module the page will ask for, known up front, so the browser fetches the user's unbundled
    // modules in one go instead of one import at a time. A story file that does not compile has no
    // list: its page is served all the same, and says why.
    const seen = new Set<string>();
    await importsOf(script, seen);
    await importsOf(`${base}/preview/${match[1]}/entry.js`, seen).catch(() => {});
    const head = [...seen]
      .filter((href) => href !== script)
      .map((href) => `<link rel="modulepreload" href="${escape(href)}">`);
    // The story page is the user's code, so the user's plugins add what they need: Fast Refresh, the HMR client.
    const html = await server.transformIndexHtml(req.url!, storyPage(story, script, head));
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' })
      .end(html);
  };
}

// ───────────────────────────── static build ─────────────────────────────

type Chunk = Rolldown.OutputChunk & { viteMetadata?: { importedCss: Set<string> } };

/**
 * What the user's Vite bundles for the story pages: the page's script, and every story file as it
 * is. An `entry.js` imports a story from its file's chunk by name, so the exports have to survive.
 */
export const storyPageBundle = (root: string, storyFiles: string[]): Rolldown.RolldownOptions => ({
  input: {
    'story-page': PAGE_SCRIPT,
    ...Object.fromEntries(storyFiles.map((file, i) => [`story-${i}`, path.join(root, file)])),
  },
  preserveEntrySignatures: 'exports-only',
  // A play function that fails says where in the author's file. The maps are files next to the
  // scripts and no script names its own, so they cost a page nothing until one is asked for. They
  // hold positions and no source text, and name a source from the project's root, wherever the build is hosted.
  output: {
    sourcemap: 'hidden',
    sourcemapExcludeSources: true,
    sourcemapPathTransform: (source, map) =>
      `/${path.relative(root, path.resolve(path.dirname(map), source))}`,
  },
});

/**
 * The `entry.js` of a static build. A story that arrives in place has no page that names what it
 * needs, so its entry does: its stylesheets, and every script, which the page then asks for in one
 * go and not one import after another. It runs none of them until the page asks for the story.
 */
const builtEntry = (story: StoryEntry, file: string, files: string[], css: string[]) =>
  `export const load = async () => (await import(${JSON.stringify(file)})).${story.exportName};
export const files = ${JSON.stringify(files)};
${aboutStory(story)}${css.length > 0 ? `export const css = ${JSON.stringify(css)};\n` : ''}`;

/** The files of one story's page in a static build: the same page, and its `entry.js`. */
export function storyPageFiles(
  story: StoryEntry,
  { root, base, chunks }: { root: string; base: string; chunks: Chunk[] },
) {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const closure = (entry: Chunk, seen = new Set<Chunk>()) => {
    if (seen.has(entry)) return seen;
    seen.add(entry);
    entry.imports.forEach((file) => byName.has(file) && closure(byName.get(file)!, seen));
    return seen;
  };
  const entryOf = (file: string) =>
    chunks.find((chunk) => chunk.isEntry && chunk.facadeModuleId === file);
  const page = entryOf(PAGE_SCRIPT);
  const file = entryOf(path.join(root, story.importPath));
  if (!page || !file) throw new Error(`No chunk was built for ${story.importPath}.`);

  const url = (fileName: string) => `${base}${fileName}`;
  const files = [...closure(file)];
  const css = files.flatMap((chunk) => [...(chunk.viteMetadata?.importedCss ?? [])]).map(url);
  const head = [
    ...css.map((href) => `<link rel="stylesheet" href="${escape(href)}">`),
    // By its whole address, like every other file: a host may serve this page without the slash at its end.
    `<link rel="modulepreload" href="${escape(url(`preview/${story.id}/entry.js`))}">`,
    ...[...closure(file, closure(page))]
      .filter((chunk) => chunk !== page)
      .map((chunk) => `<link rel="modulepreload" href="${escape(url(chunk.fileName))}">`),
  ];
  return {
    [`preview/${story.id}/index.html`]: storyPage(story, url(page.fileName), head),
    [`preview/${story.id}/entry.js`]: builtEntry(
      story,
      url(file.fileName),
      files.map((chunk) => url(chunk.fileName)),
      css,
    ),
  };
}
