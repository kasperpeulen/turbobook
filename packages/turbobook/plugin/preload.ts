// The story page in dev is the user's unbundled code, served by Vite's own client environment.
// This lists every module such a page imports statically, directly or not, so the page can ask for
// all of them at once instead of one import at a time.
import { parseAstAsync, type DevEnvironment } from 'vite';

type Statement = { type: string; source?: { value?: unknown } };

export function createImportClosure(environment: DevEnvironment) {
  const known = new Map<string, { etag?: string; imports: string[] }>();

  /** `url` is the module as Vite names it for the browser: `/@fs/...`, `/@id/...` or a path from the project root. */
  async function importsOf(url: string) {
    // The transform middleware unwraps `/@id/` before it transforms. This does the same.
    const result = await environment.transformRequest(url.startsWith('/@id/') ? url.slice(5).replace('__x00__', '\0') : url);
    if (!result) return [];
    const hit = known.get(url);
    if (hit && hit.etag === result.etag) return hit.imports;
    const program = (await parseAstAsync(result.code)) as unknown as { body: Statement[] };
    const imports = program.body
      .filter((statement) => ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(statement.type))
      .map((statement) => statement.source?.value)
      .filter((source): source is string => typeof source === 'string' && source.startsWith('/'));
    known.set(url, { etag: result.etag, imports });
    return imports;
  }

  return async function closure(url: string, seen = new Set<string>()): Promise<string[]> {
    if (seen.has(url)) return [];
    seen.add(url);
    await Promise.all((await importsOf(url)).map((imported) => closure(imported, seen)));
    return [...seen];
  };
}
