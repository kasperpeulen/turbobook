// Where in the author's file something happened. A stack names the code the browser ran, which is
// not the code the author wrote: the script's source map leads back. It is asked for when a play
// function fails, and not before.
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';

import type { SourceLocation } from '../shared/contracts.ts';

const maps = new Map<string, Promise<TraceMap | undefined>>();

/** A run that failed waits for this before it says so: not for long. */
const patience = () => ({ signal: AbortSignal.timeout(2000) });

/** Vite's dev server names a script's source map in its last line, and has the map inside that line. A build writes it next to the script. */
async function mapOf(url: string) {
  const [, named = `${url}.map`] =
    /\/\/# sourceMappingURL=(\S+)\s*$/.exec(await (await fetch(url, patience())).text()) ?? [];
  return new TraceMap(await (await fetch(new URL(named, url), patience())).json(), url);
}

/** The first place a stack names, in the source. Nothing when that is a dependency, or cannot be told. */
export async function where(stack = ''): Promise<SourceLocation | undefined> {
  const [, url, line, column] = /(https?:\/\/[^\s)]+?):(\d+):(\d+)/.exec(stack) ?? [];
  if (!url || url.includes('/node_modules/')) return;
  try {
    if (!maps.has(url)) maps.set(url, mapOf(url));
    const map = await maps.get(url);
    // A stack counts columns from 1, a source map from 0.
    const found =
      map && originalPositionFor(map, { line: Number(line), column: Number(column) - 1 });
    if (!found?.source) return;
    const file = new URL(found.source).pathname;
    return file.includes('/node_modules/')
      ? undefined
      : { file, line: found.line, column: found.column + 1 };
  } catch {
    return;
  }
}

/** A stack that is taken now and read only when something fails. */
export type Site = { stack?: string };

/**
 * The stack above `callee`, which starts at whoever called it. `callee` has to take it itself,
 * before it calls on: in a module a call in tail position ends the frame it was made from (WebKit
 * does that), and a frame that is gone cannot be found.
 */
export function callerOf(callee: (...args: never[]) => unknown): Site {
  const site: Site = {};
  (Error as { captureStackTrace?: (site: Site, callee: unknown) => void }).captureStackTrace?.(
    site,
    callee,
  );
  return site;
}
