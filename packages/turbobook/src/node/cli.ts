#!/usr/bin/env node
// The command line, `turbobook <address> [key=value…]`: it prints the answer at an address of
// Turbobook's API, as text for a reader, or as JSON with `--json`. It is a printer over the Node SDK
// (`connect.ts`): what there is to ask, and how each answer reads, is the server's to say.
//
// The answer goes to stdout and nothing else does; what it talked to, and an error, go to stderr.
// It exits 0 with an answer, 1 when the answer is an error, 2 when the command itself is wrong.
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { connect, type Turbobook } from './connect.ts';

const USAGE = `Usage: turbobook [address] [key=value…] [--json] [--budget <characters>] [--cwd <folder> | --url <url> | --dir <folder>]

  turbobook                         what there is to ask
  turbobook components              every component, with its stories
  turbobook component/<id>          one component: its props, its story file, its stories with their code
  turbobook tests/run files=<file>  runs the stories of a file, and says how each came out

Without --url or --dir it asks the project's dev server when one runs, and otherwise starts the
project in this process. --json prints the answer's data. --budget cuts the text (default 8000
characters; 0 for all of it). A picture is saved to a file, and its path printed.`;

/** How much text is printed at most, by default: about 2,000 tokens. */
const BUDGET = 8_000;

type Operation = {
  requestBody?: {
    content?: Record<string, { schema?: { properties?: Record<string, { type?: string }> } }>;
  };
};
type Catalog = { paths: Record<string, Record<string, Operation>> };

const fail = (message: string, code = 1): never => {
  process.stderr.write(`${message}\n`);
  process.exit(code);
};

/** The tool an address is, from the catalog: `story/x` is `/api/story/{storyId}.json`. */
function toolOf(catalog: Catalog, address: string) {
  for (const [route, operations] of Object.entries(catalog.paths)) {
    const pattern = route
      .replace(/^\/api\//, '')
      .replace(/\.json$/, '')
      .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
      .replace(/\{\w+\}/g, '[^/]+');
    if (new RegExp(`^${pattern}$`).test(address)) return operations;
  }
}

/** The body of a write from `key=value`: a value is JSON when it reads as JSON; a field that is a list takes one value or several. */
function bodyOf(pairs: string[], operation: Operation | undefined) {
  const fields = operation?.requestBody?.content?.['application/json']?.schema?.properties ?? {};
  const body: Record<string, unknown> = {};
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    if (at < 1) fail(`"${pair}" is not key=value.\n\n${USAGE}`, 2);
    const key = pair.slice(0, at);
    const text = pair.slice(at + 1);
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      value = text;
    }
    // A list field takes `key=a key=b` as well as `key='["a","b"]'`; a story id is a string even when it reads as a number.
    if (fields[key]?.type === 'array') {
      const values = Array.isArray(value) ? value : [text];
      body[key] = [...((body[key] as unknown[] | undefined) ?? []), ...values];
    } else body[key] = fields[key]?.type === 'string' ? text : value;
  }
  return body;
}

/** Text cut at a line, at most `budget` characters, saying what was cut. */
function cut(text: string, budget: number) {
  if (budget <= 0 || text.length <= budget) return text;
  const at = text.lastIndexOf('\n', budget);
  const kept = text.slice(0, at > 0 ? at : budget);
  const lines = text.slice(kept.length).split('\n').length - 1;
  return `${kept}\n\n… ${lines} more lines (${text.length - kept.length} characters) were cut. Ask for less, or with \`--budget 0\` for all of it.\n`;
}

const said = (turbobook: Turbobook, ms: number) =>
  ({
    attached: `turbobook: the dev server at ${turbobook.url}`,
    local: `turbobook: no dev server runs, so the project was started in this process (${(ms / 1000).toFixed(1)} s). Nothing of it can be opened in a browser.`,
    static: `turbobook: a static build${turbobook.url ? ` at ${turbobook.url}` : ''}. Nothing runs in it.`,
  })[turbobook.mode];

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        budget: { type: 'string' },
        cwd: { type: 'string' },
        url: { type: 'string' },
        dir: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    return fail(`${(error as Error).message}\n\n${USAGE}`, 2);
  }
  const { values, positionals } = parsed;
  if (values.help) return void process.stdout.write(`${USAGE}\n`);
  const budget = values.budget === undefined ? BUDGET : Number(values.budget);
  if (!Number.isInteger(budget) || budget < 0)
    return fail(`--budget is a number of characters, 0 for no limit.`, 2);
  const [first = 'openapi', ...pairs] = positionals;
  const address = first.replace(/^\/+|\/+$/g, '').replace(/\.(json|md)$/, '');
  // An address with `.json` asks for its data, as `--json` does.
  const json = values.json || first.endsWith('.json');

  const started = performance.now();
  const turbobook = await connect({ cwd: values.cwd, url: values.url, dir: values.dir }).catch(
    (error: Error) => fail(`turbobook: ${error.message}`),
  );
  const stop = () => void turbobook.close().finally(() => process.exit(130));
  process.once('SIGINT', stop).once('SIGTERM', stop);
  process.stderr.write(`${said(turbobook, performance.now() - started)}\n`);
  try {
    const catalog = (await (await turbobook.fetch('openapi.json')).json()) as Catalog;
    const tool = toolOf(catalog, address);
    // A tool of the catalog is a read or a write; an address it does not list is a write when it is given fields.
    const write = tool ? Boolean(tool.post && !tool.get) : pairs.length > 0;
    if (pairs.length > 0 && !write)
      return fail(`\`${address}\` is a read: it takes no key=value.`, 2);
    const ending = json ? 'json' : 'md';
    const response = await turbobook.fetch(
      `${address}.${ending}`,
      write
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(bodyOf(pairs, tool?.post)),
          }
        : undefined,
    );
    const type = response.headers.get('content-type') ?? '';
    if (type.startsWith('image/')) {
      const file = path.join(
        tmpdir(),
        'turbobook',
        `${address.replace(/\//g, '-')}.${type.split('/')[1].split(';')[0]}`,
      );
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(await response.arrayBuffer()));
      process.stdout.write(`${file}\n`);
    } else {
      if (!response.ok) {
        // What went wrong, in the server's words: its message, or its text.
        const text = type.includes('json')
          ? (((await response.json()) as { message?: string }).message ??
            `It answered ${response.status}.`)
          : await response.text();
        const hint =
          !tool && response.status === 404 ? '`turbobook` lists what there is to ask.\n' : '';
        process.stderr.write(`${text.endsWith('\n') ? text : `${text}\n`}${hint}`);
        process.exitCode = 1;
      } else if (json && type.includes('json'))
        process.stdout.write(`${JSON.stringify(await response.json(), null, 2)}\n`);
      else process.stdout.write(cut(await response.text(), budget));
    }
  } catch (error) {
    process.stderr.write(`turbobook: ${(error as Error).message}\n`);
    process.exitCode = 1;
  } finally {
    await turbobook.close();
  }
  // What a local server leaves behind (a watcher of its config, a pool) does not keep the command line alive.
  process.exit();
}

await main();
