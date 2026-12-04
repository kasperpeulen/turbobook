// A revision is one hash over everything a module loads, itself included. A report of a run is
// valid for the revision the run saw (see `reports.ts`), so this file is what keeps the server
// from showing a value of code that has since changed.
//
// What a module loads is read from Vite's client module graph, and every module counts by what Vite
// compiled it to. That is the code a browser is served at this moment, so a revision is never ahead
// of what a run can have seen: a file that is saved but not yet noticed by Vite is in neither.
// It runs none of the code, it is the same after a restart, and a save that changes nothing keeps it.
// Nothing below a stylesheet is looked at: a CSS tool may read the whole project (Tailwind does) to
// produce a sheet, and the sheet is what a story gets.
//
// A revision is computed when it is asked for, from what Vite holds then. Nothing is kept that
// could go stale; once a story's modules are compiled, the walk waits for nothing.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import {
  isCSSRequest,
  normalizePath,
  type DevEnvironment,
  type EnvironmentModuleNode,
  type ResolvedConfig,
  type TransformResult,
} from 'vite';

/** 64 bits, as two numbers. The digests of a set of modules are combined with XOR, so no order is needed. */
type Digest = [number, number];
const digest = (text: string | Buffer): Digest => {
  const hash = createHash('sha1').update(text).digest();
  return [hash.readUInt32LE(0), hash.readUInt32LE(4)];
};
const hex = ([a, b]: Digest) =>
  (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
const LOCKFILES = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const FAILED: Digest = digest('failed');

/**
 * What every revision of a project starts from: the lockfile, the Vite config and what the config
 * gives every module (`define`, the mode, env variables). Dependencies are not hashed file by file,
 * so an upgrade reaches a revision through the lockfile.
 */
export async function projectSeed(
  config: Pick<
    ResolvedConfig,
    'root' | 'configFile' | 'configFileDependencies' | 'define' | 'mode' | 'env'
  >,
) {
  const files = [config.configFile, ...config.configFileDependencies].filter(
    (file): file is string => Boolean(file),
  );
  for (let dir = config.root; ; dir = path.dirname(dir)) {
    const lockfile = LOCKFILES.map((name) => path.join(dir, name)).find((file) => existsSync(file));
    if (lockfile) files.push(lockfile);
    if (lockfile || dir === path.dirname(dir)) break;
  }
  const contents = await Promise.all(
    files.map((file) =>
      readFile(file).then(
        (content) => hex(digest(content)),
        () => 'missing',
      ),
    ),
  );
  return hex(digest(JSON.stringify([contents, config.define ?? {}, config.mode, config.env])));
}

export type Change = { type: 'create' | 'update' | 'delete'; file: string };
export type Revisions = ReturnType<typeof createRevisions>;

/** `seed` is part of every revision. `client` is the environment that serves the story pages. */
export function createRevisions(client: DevEnvironment, seed: string | Promise<string>) {
  /** One digest per thing Vite compiled: of the module's id and its code. */
  const compiled = new WeakMap<TransformResult, Digest>();
  /** Per root that was asked for: the revision it was last given. */
  const given = new Map<string, string>();
  /** The roots a change may have reached since the last settling, each with the revision it had before. */
  const touched = new Map<string, string | undefined>();

  const digestOf = (node: EnvironmentModuleNode, result: TransformResult) => {
    // The same code after a restart: without the cache keys Vite adds to the imports in it.
    if (!compiled.has(result))
      // By the module's id, not its URL: one module can be reached at two URLs (`/@fs/…` and
      // `/@fs//…`), and the one it has is whichever importer asked first.
      compiled.set(
        result,
        digest(`${node.id ?? node.url}\n${result.code.replace(/[?&][tv]=[\w-]+/g, '')}`),
      );
    return compiled.get(result)!;
  };
  /** A module that does not compile is still part of what the page loads: it counts as that. */
  const compile = (node: EnvironmentModuleNode) =>
    client.transformRequest(node.url).then(
      (result) => (result ? digestOf(node, result) : FAILED),
      () => FAILED,
    );

  async function compute(url: string) {
    let [a, b] = digest(`${await seed}\n${url}`);
    await client.transformRequest(url).catch(() => {});
    const root = await client.moduleGraph.getModuleByUrl(url);
    const seen = new Set(root ? [root] : []);
    // Level by level: what Vite has not compiled (again) yet is compiled together, and the rest is a walk without a wait.
    for (let level = [...seen]; level.length > 0;) {
      const digests = level.every((node) => node.transformResult)
        ? level.map((node) => digestOf(node, node.transformResult!))
        : await Promise.all(level.map(compile));
      const next: EnvironmentModuleNode[] = [];
      level.forEach((node, i) => {
        a ^= digests[i][0];
        b ^= digests[i][1];
        if (isCSSRequest(node.url)) return;
        for (const imported of node.importedModules) {
          // A dependency is covered by the lockfile. Its files are neither compiled nor hashed here.
          if (seen.has(imported) || imported.id?.includes('/node_modules/')) continue;
          seen.add(imported);
          next.push(imported);
        }
      });
      level = next;
    }
    return hex([a, b]);
  }

  return {
    /** The revision of what the module at this URL loads, as Vite serves it now. */
    async of(url: string): Promise<string> {
      const rev = await compute(url);
      given.set(url, rev);
      return rev;
    },

    /**
     * A file was added, changed or removed. Notes which roots it may have reached, for `settle`.
     * A change is followed up the graph, through whatever imports the file, to the roots. A file
     * that appears or goes away can change what any import resolves to, so then it is every root.
     */
    reached({ type, file }: Change) {
      const note = (url: string) => void (touched.has(url) || touched.set(url, given.get(url)));
      const seen = new Set<EnvironmentModuleNode>();
      const up = (node: EnvironmentModuleNode) => {
        if (seen.has(node)) return;
        seen.add(node);
        if (given.has(node.url)) note(node.url);
        node.importers.forEach(up);
      };
      if (type !== 'update') [...given.keys()].forEach(note);
      client.moduleGraph.getModulesByFile(normalizePath(file))?.forEach(up);
    },

    /**
     * Resolves to the root URLs whose revision is another one than before the changes noted since
     * the last time: a save that changed nothing changes none.
     */
    async settle(): Promise<string[]> {
      const before = [...touched];
      touched.clear();
      const after = await Promise.all(before.map(([url]) => compute(url).catch(() => undefined)));
      before.forEach(([url], i) => after[i] && given.set(url, after[i]));
      return before.filter(([, rev], i) => rev !== after[i]).map(([url]) => url);
    },
  };
}
