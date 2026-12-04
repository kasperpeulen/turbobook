// The Node SDK, `turbobook/node`: a program's way to Turbobook's data, the same addresses the
// manager reads. It has no runtime of its own and keeps no state: it reaches the one server there is.
//
//   attached  a dev server of the project is running: it is asked over HTTP.
//   local     none is: the project's own Vite is started in this process, without a port and
//             without the manager, and its API is asked in the process.
//   static    a static build: its files are read (`dir`), or it is asked over HTTP (`url`).
//
// Every answer is a `Response`, at an address from the API's root: `story/<id>.json` for the data,
// `story/<id>.md` for the text. `api()` is the typed client the manager uses.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Hono } from 'hono';
import type { Plugin, ViteDevServer } from 'vite';

import type { Core } from '../server/api.ts';
import { jsonAsText } from '../server/text.ts';
import { client } from '../shared/client.ts';

/** The data of a typed call's answer, or the server's error thrown (`DetailedError`): Hono's own. */
export { parseResponse, DetailedError } from 'hono/client';

export type ConnectOptions = {
  /** The project: the folder of its Vite config, or one below it. Default: the current folder. */
  cwd?: string;
  /** A server to ask: a dev server's Turbobook (`http://localhost:6700/__turbobook`) or a deployed static build. */
  url?: string;
  /** The folder of a static build. */
  dir?: string;
};

export type Mode = 'attached' | 'local' | 'static';

export type Turbobook = {
  /** How this program reaches the project. */
  mode: Mode;
  /** Where Turbobook is served, when it is served: attached, or a static build asked over HTTP. */
  url?: string;
  /** The project's folder, when it was found from a folder. */
  root?: string;
  /** The answer at an address from the API's root: `story/<id>.json`, `story/<id>.md`, `tests/run.json`. */
  fetch(address: string, init?: RequestInit): Promise<Response>;
  /** The typed client of the core's API, or of an addon's with `api<typeof app>()`. */
  api<App extends Hono<any, any, any> = Core>(): ReturnType<typeof client<App>>;
  /** Ends what this connection started: in local mode the server, and what runs the stories. */
  close(): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
};

/** Where a dev server that listens says where it is (see `turbobook()` in `plugin/index.ts`). */
const RECORD = 'node_modules/.cache/turbobook/server.json';
const CONFIGS = ['ts', 'mts', 'js', 'mjs', 'cts', 'cjs'].map(
  (extension) => `vite.config.${extension}`,
);
/** How long a recorded server has to answer before it is taken to be gone. */
const ATTACH_MS = 2_000;

/** The folder of the project's Vite config, from `cwd` up. */
function projectOf(cwd: string) {
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (CONFIGS.some((name) => existsSync(path.join(dir, name)))) return dir;
    if (dir === path.dirname(dir))
      throw new Error(
        `There is no Vite config in ${path.resolve(cwd)} or above it. Turbobook is a plugin of a project's Vite config: ask from that project's folder, or name it (\`--cwd <folder>\`).`,
      );
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Alive, and someone else's.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** The dev server the project's record names, when it runs and answers. */
async function recorded(root: string) {
  try {
    const { url, pid } = JSON.parse(await readFile(path.join(root, RECORD), 'utf8')) as {
      url: string;
      pid: number;
    };
    if (!alive(pid)) return undefined;
    const response = await fetch(`${url}/api/openapi.json`, {
      signal: AbortSignal.timeout(ATTACH_MS),
    });
    return response.ok ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Over HTTP. */
const over = (url: string) => (address: string, init?: RequestInit) =>
  fetch(`${url.replace(/\/$/, '')}/api/${address}`, init);

/** What a static build answers to a write: it has none. */
const noWrites = (address: string) =>
  Response.json(
    {
      message: `A static build is files: \`${address.replace(/\.(json|md)$/, '')}\` is a write, and needs a dev server.`,
    },
    { status: 405 },
  );

/**
 * A static build, read through `get`. It has no writes. It has the text of a tool, and of anything
 * else only the JSON, which is then read as its text is on a server. A file server has no words of
 * its own for what it does not have: they are said here.
 */
const frozen =
  (get: (address: string) => Promise<Response>) => async (address: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') return noWrites(address);
    const response = await get(address);
    if (response.status !== 404) return response;
    if (address.endsWith('.md')) {
      const json = await get(address.replace(/\.md$/, '.json'));
      if (json.ok)
        return new Response(`${jsonAsText(await json.json())}\n`, {
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        });
    }
    return Response.json(
      { message: `A static build has no answer at ${address.replace(/\.(json|md)$/, '')}.` },
      { status: 404 },
    );
  };

/** A static build's files, by their address. */
const files = (dir: string) => async (address: string) => {
  const file = path.join(dir, 'api', address);
  if (path.relative(path.join(dir, 'api'), file).startsWith('..'))
    return Response.json({ message: `${address} is not an address.` }, { status: 400 });
  try {
    const body = await readFile(file);
    const type = file.endsWith('.json')
      ? 'application/json'
      : file.endsWith('.md')
        ? 'text/markdown; charset=utf-8'
        : 'application/octet-stream';
    return new Response(body, { headers: { 'content-type': type } });
  } catch {
    return new Response(null, { status: 404 });
  }
};

/** Whether the catalog behind `send` lists a write: only a server that stays has one. */
async function isLive(send: (address: string) => Promise<Response>) {
  const response = await send('openapi.json');
  if (!response.ok)
    throw new Error(`There is no Turbobook there: \`openapi.json\` answered ${response.status}.`);
  const { paths } = (await response.json()) as { paths: Record<string, Record<string, unknown>> };
  return Object.values(paths).some((operations) => 'post' in operations);
}

/** The project's own Vite, started in this process: no port, no watcher, no manager. */
async function startLocal(root: string) {
  const require = createRequire(path.join(root, 'package.json'));
  const vite = (await import(pathToFileURL(require.resolve('vite')).href)) as typeof import('vite');
  const server: ViteDevServer = await vite.createServer({
    root,
    // What Vite says is for a person at a dev server; an error still says itself.
    logLevel: 'error',
    server: { middlewareMode: true, watch: null, hmr: false },
  });
  const plugin = server.config.plugins.find((plugin: Plugin) => plugin.name === 'turbobook') as
    | (Plugin & {
        api: { request: (path: string, init?: RequestInit) => Response | Promise<Response> };
      })
    | undefined;
  if (!plugin) {
    await server.close();
    throw new Error(`The Vite config in ${root} has no \`turbobook()\` plugin.`);
  }
  return { server, request: plugin.api.request };
}

/**
 * Connects to the project's Turbobook: the dev server when one runs, else the project in this
 * process. With `url` or `dir`, to that server or build.
 */
export async function connect({
  cwd = process.cwd(),
  url,
  dir,
}: ConnectOptions = {}): Promise<Turbobook> {
  let mode: Mode;
  let send: (address: string, init?: RequestInit) => Promise<Response>;
  let root: string | undefined;
  let close = async () => {};
  if (dir) {
    mode = 'static';
    send = frozen(files(path.resolve(cwd, dir)));
    if (!existsSync(path.resolve(cwd, dir, 'api/openapi.json')))
      throw new Error(
        `${path.resolve(cwd, dir)} is not a static build of Turbobook: it has no api/openapi.json.`,
      );
  } else if (url) {
    mode = (await isLive(over(url))) ? 'attached' : 'static';
    send = mode === 'static' ? frozen(over(url)) : over(url);
  } else {
    root = projectOf(cwd);
    url = await recorded(root);
    if (url) {
      mode = 'attached';
      send = over(url);
    } else {
      mode = 'local';
      const local = await startLocal(root);
      send = async (address, init) => local.request(`/api/${address}`, init);
      close = () => local.server.close();
    }
  }
  let closed: Promise<void> | undefined;
  const end = () => (closed ??= close());
  return {
    mode,
    url,
    root,
    fetch: send,
    api: <App extends Hono<any, any, any> = Core>() =>
      client<App>((address, init) => send(address.replace(/^\/api\//, ''), init)),
    close: end,
    [Symbol.asyncDispose]: end,
  };
}
