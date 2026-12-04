// Serves the modules of the manager's own Vite environment to the browser.
//
// Vite's dev server only serves its `client` environment. A second browser environment has to be
// served by whoever owns it, under a prefix, and every import inside a served module has to be
// sent back to that prefix. The same pass over a module's imports gives the preload list.
//
// The prebuilt core is not part of this: it is final ES modules, served as files. A module of the
// environment refers to it as `sbcore://<file>`, a made-up URL scheme that Vite leaves alone.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseAstAsync, type DevEnvironment } from 'vite';

export const CORE_SCHEME = 'sbcore://';

type Served = { etag?: string; code: string; imports: string[] };
type Node = { type: string; start: number; end: number; [key: string]: any };
type ManifestChunk = { file: string; imports?: string[] };

export function createModuleServer(environment: DevEnvironment, { prefix, corePrefix, clientDist }: { prefix: string; corePrefix: string; clientDist: string }) {
  const served = new Map<string, Served>();
  // The prebuild knows what each of its files imports. No need to read them again.
  const manifest = JSON.parse(readFileSync(path.join(clientDist, '.vite/manifest.json'), 'utf8')) as Record<string, ManifestChunk>;
  const coreImports = new Map(Object.values(manifest).map((chunk) => [chunk.file, (chunk.imports ?? []).map((key) => manifest[key].file)]));

  /** `url` is the module as Vite names it: `/@fs/...`, `/@id/...` or a path from the project root. */
  async function load(url: string): Promise<Served | null> {
    // The transform middleware unwraps `/@id/` before it transforms. This does the same.
    const id = url.startsWith('/@id/') ? url.slice(5).replace('__x00__', '\0') : url;
    const result = await environment.transformRequest(id);
    if (!result) return null;
    const hit = served.get(url);
    if (hit && hit.etag === result.etag) return hit;

    const program = (await parseAstAsync(result.code)) as unknown as { body: Node[] };
    const edits: { start: number; end: number; url: string }[] = [];
    const imports: string[] = [];
    const rewrite = (source: Node | undefined, isStatic: boolean) => {
      if (source?.type !== 'Literal' || typeof source.value !== 'string') return;
      if (!source.value.startsWith('/') && !source.value.startsWith(CORE_SCHEME)) return;
      edits.push({ start: source.start, end: source.end, url: browserUrl(source.value) });
      if (isStatic) imports.push(source.value);
    };
    for (const statement of program.body) {
      if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(statement.type)) rewrite(statement.source, true);
    }
    if (result.code.includes('import(')) {
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach(walk);
        if ((node as Node).type === 'ImportExpression') rewrite((node as Node).source, false);
        for (const value of Object.values(node)) walk(value);
      };
      walk(program.body);
    }
    let code = result.code;
    for (const edit of edits.sort((a, b) => b.start - a.start)) {
      code = `${code.slice(0, edit.start)}${JSON.stringify(edit.url)}${code.slice(edit.end)}`;
    }
    const entry = { etag: result.etag, code, imports };
    served.set(url, entry);
    return entry;
  }

  const browserUrl = (url: string) => (url.startsWith(CORE_SCHEME) ? `${corePrefix}/${url.slice(CORE_SCHEME.length)}` : `${prefix}${url}`);

  /**
   * Every module `url` imports statically, directly or not, as browser URLs: what the browser
   * will ask for before it can run `url`.
   */
  async function closure(url: string, seen = new Set<string>()): Promise<string[]> {
    if (seen.has(url)) return [];
    seen.add(url);
    const imports = url.startsWith(CORE_SCHEME)
      ? (coreImports.get(url.slice(CORE_SCHEME.length)) ?? []).map((file) => CORE_SCHEME + file)
      : ((await load(url))?.imports ?? []);
    await Promise.all(imports.map((imported) => closure(imported, seen)));
    return [...seen].map(browserUrl);
  }

  return { load, closure, browserUrl };
}
