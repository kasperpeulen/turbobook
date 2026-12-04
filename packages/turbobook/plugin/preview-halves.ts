// The story page's half of an addon is not injected into a story page: the project's preview file
// imports it and lists it in `addons`, so a story file carries everything it needs through its own
// imports (CSF4). An addon is therefore named twice, in `vite.config.ts` and in the preview file.
// This is what finds the second one missing.
import path from 'node:path';
import { parseSync } from 'vite';

import type { Addons } from './routes.ts';

type Half = Addons['previews'][number];

/**
 * The halves that the preview file does not import. The file is parsed, not run: every module its
 * `import` and `export … from` statements name is resolved the way Vite resolves it, and compared
 * with the files. So the import has to be in the preview file itself. Whether what was imported is
 * also listed in `addons` is not looked at.
 */
export async function missingHalves(file: string, code: string, halves: Half[], resolve: (source: string) => Promise<string | undefined>): Promise<Half[]> {
  if (halves.length === 0) return [];
  const { staticImports, staticExports } = parseSync(file, code, { lang: path.extname(file).slice(1) as 'ts' | 'tsx' | 'js' | 'jsx' }).module;
  const named = [...staticImports.map((statement) => statement.moduleRequest.value), ...staticExports.flatMap((statement) => statement.entries.map((entry) => entry.moduleRequest?.value))];
  const imported = new Set((await Promise.all(named.map((source) => (source ? resolve(source).catch(() => undefined) : undefined)))).map((id) => id?.split('?')[0]));
  return halves.filter((half) => !imported.has(half.file));
}
