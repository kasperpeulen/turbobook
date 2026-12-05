// What every story's parameters are, without running a story and without a build of the project:
// one module imports the project's preview file and every story file, Rolldown bundles it into one
// script, a browser runs that, and each story hands over the parameters it composed
// (`Story.composed.parameters`).
//
// Rolldown is called by itself, not through Vite: a story file is a module like any other, a
// stylesheet is nothing here, and neither Turbobook's plugin nor the project's are needed to import
// one. Vite's dev server took three times as long to hand the same modules to the page one by one,
// and Vite's build four times as long to bundle them.
//
// Nothing drives the browser: it is started with the page's address before anything is bundled,
// the page's request waits for the bundle, and the page posts what it found back to this server.
//
// Usage: pnpm node tools/extract.ts [project=host] [globs=src/**/*.stories.tsx] [out.json]
//   CONDITIONS=storybook  export conditions the project resolves by
//   CHROME=<path>         the browser to use, instead of the one that is found
import { spawn } from 'node:child_process';
import { existsSync, globSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, type IncomingMessage } from 'node:http';
import { enableCompileCache } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import type { Plugin } from 'rolldown';

// What Node compiles of Rolldown's own JavaScript is kept between runs.
enableCompileCache();
const started = performance.now();
const since = () => Math.round(performance.now() - started);
const root = path.resolve(process.argv[2] ?? 'host');
const patterns = (process.argv[3] ?? 'src/**/*.stories.tsx').split(',');

/** Playwright's headless shell when it is installed (it starts fastest), or a Chrome of the machine. */
function browser() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = path.join(
    os.homedir(),
    process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright',
  );
  const shells = globSync('chromium_headless_shell-*/*/chrome-headless-shell', { cwd: cache });
  const newest = shells.toSorted(
    (a, b) => Number.parseInt(b.split('-')[1]!) - Number.parseInt(a.split('-')[1]!),
  )[0];
  if (newest) return path.join(cache, newest);
  const installed = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((file) => existsSync(file));
  if (installed) return installed;
  throw new Error('No browser found. Name one with CHROME=<path>.');
}

// The page's address is known before anything is bundled, so the browser starts first.
let bundled: ((code: string) => void) | undefined;
const bundle = new Promise<string>((resolve) => (bundled = resolve));
let extracted: ((stories: string) => void) | undefined;
const stories = new Promise<string>((resolve) => (extracted = resolve));
const body = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
};
const http = createHttpServer((request, response) => {
  if (request.url === '/extracted')
    return void body(request).then((text) => {
      response.end();
      extracted!(text);
    });
  if (request.url === '/extract.js')
    return void bundle.then((code) => {
      response.setHeader('content-type', 'text/javascript');
      response.end(code);
    });
  response.setHeader('content-type', 'text/html');
  response.end('<!doctype html><script type="module" src="/extract.js"></script>');
});
await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
const profile = mkdtempSync(path.join(os.tmpdir(), 'turbobook-extract-'));
const chrome = spawn(
  browser(),
  [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--no-first-run',
    '--disable-extensions',
    '--disable-background-networking',
    `--user-data-dir=${profile}`,
    origin,
  ],
  { stdio: 'ignore' },
);
const launched = since();

const files = patterns
  .flatMap((pattern) =>
    globSync(pattern, {
      cwd: root,
      exclude: (name) => name === '__screenshots__' || name === 'node_modules',
    }),
  )
  .map((file) => path.resolve(root, file));
const entry = path.join(root, 'node_modules/.extract-entry.ts');
// The project's preview file comes first, as on a story page: what it sets up is there when a story file is imported.
const previewFile = path.join(root, '.turbobook/preview.tsx');
// One string for all of it: what is not JSON (a function, a component) is left out as it is made.
writeFileSync(
  entry,
  `${existsSync(previewFile) ? `import ${JSON.stringify(previewFile)};\n` : ''}${files.map((file, index) => `import * as m${index} from ${JSON.stringify(file)};`).join('\n')}
const files = ${JSON.stringify(files.map((file) => path.relative(root, file)))};
const stories = [${files.map((_, index) => `m${index}`).join(', ')}].flatMap((module, index) =>
  Object.entries(module as Record<string, { composed?: { parameters: unknown } }>)
    .filter(([, value]) => value?.composed)
    .map(([name, value]) => ({ file: files[index], name, parameters: value.composed!.parameters })),
);
void fetch('/extracted', { method: 'POST', body: JSON.stringify(stories) });
`,
);

// Imported only now, so the browser is starting while Node loads it.
const { rolldown } = await import('rolldown');
/**
 * A folder outside the workspace has no packages of its own: it gets the project's. Only this
 * repository needs it. The filter keeps Rolldown from calling into JavaScript for any other import.
 */
const outside: Plugin = {
  name: 'outside',
  resolveId: {
    filter: { id: /^@?turbobook\b/ },
    handler(source, importer, options) {
      if (importer?.includes('/outside-addon/'))
        return this.resolve(source, path.join(root, 'index.html'), { ...options, skipSelf: true });
    },
  },
};
const build = await rolldown({
  input: entry,
  cwd: root,
  platform: 'browser',
  logLevel: 'silent',
  resolve: {
    // CONDITIONS names the export conditions a project resolves by (Storybook's own UI swaps a module for a mock under `storybook`).
    conditionNames: [
      ...(process.env.CONDITIONS?.split(',') ?? []),
      'module',
      'browser',
      'production',
      'import',
      'default',
    ],
  },
  // A stylesheet and a picture are nothing here: no story is shown.
  moduleTypes: {
    '.css': 'empty',
    '.svg': 'empty',
    '.png': 'empty',
    '.jpg': 'empty',
    '.woff2': 'empty',
  },
  transform: {
    // Production, as a static build is: the libraries are smaller, and the page runs them sooner.
    define: { 'process.env.NODE_ENV': '"production"' },
    jsx: { runtime: 'automatic' },
  },
  plugins: [outside],
});
// `minify: false` is said, not left out: Rolldown otherwise takes dead code out, which took three times as long as everything else it does.
const { output } = await build.generate({ format: 'es', codeSplitting: false, minify: false });
bundled!(output[0].code);
const serving = since();

const text = await stories;
const done = since();
// The profile is the browser's until it is gone.
chrome.once('exit', () => rmSync(profile, { recursive: true, force: true, maxRetries: 3 }));
chrome.kill();
if (process.argv[4]) writeFileSync(process.argv[4], text);
console.log(
  JSON.stringify({
    files: files.length,
    stories: (JSON.parse(text) as unknown[]).length,
    kB: Math.round(text.length / 1024),
    browserStartedMs: launched,
    bundledMs: serving,
    totalMs: done,
  }),
);
await new Promise((resolve) => chrome.once('exit', resolve));
process.exit(0);
