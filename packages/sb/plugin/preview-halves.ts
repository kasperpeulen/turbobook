// The story page's half of an addon is not injected into a story page: the project's preview file
// imports it and lists it in `addons`, so a story file carries everything it needs through its own
// imports (CSF4). An addon is therefore named twice, in `vite.config.ts` and in the preview file.
// This is what finds the second one missing.
import type { Addons } from './routes.ts';

type Half = Addons['previews'][number];

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"\n]+)\1/g;

/**
 * The halves that the preview file does not import. It is read as text, as the story index is:
 * every specifier it imports is resolved the way Vite resolves it, and compared with the files.
 * So the import has to be in the preview file itself.
 */
export async function missingHalves(code: string, halves: Half[], resolve: (source: string) => Promise<string | undefined>): Promise<Half[]> {
  if (halves.length === 0) return [];
  const imported = new Set((await Promise.all([...code.matchAll(IMPORT)].map((match) => resolve(match[2]).catch(() => undefined)))).map((id) => id?.split('?')[0]));
  return halves.filter((half) => !imported.has(half.file));
}
