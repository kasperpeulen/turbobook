// The manager memoises nothing by hand: React Compiler does it, when it links the manager. A
// component or hook it cannot compile is left as it is, which is slower and says nothing. So every
// file of the manager and of the core's addons is compiled here, as the link compiles it, and none
// may come back with a diagnostic.
import { glob, readFile } from 'node:fs/promises';
import path from 'node:path';

import { transform } from 'oxc-transform-react';
import { expect, test } from 'vitest';

const src = path.join(import.meta.dirname, '..');
const files = (
  await Array.fromAsync(glob(['manager/**/*.{ts,tsx}', 'addons/**/*.{ts,tsx}'], { cwd: src }))
)
  .filter((file) => !/\.(test|stories)\.tsx?$/.test(file))
  .sort();

test('the manager is read from its folders', () => expect(files.length).toBeGreaterThan(40));

test.each(files)('React Compiler compiles %s without a diagnostic', async (file) => {
  const result = await transform(file, await readFile(path.join(src, file), 'utf8'), {
    jsx: { runtime: 'automatic' },
    reactCompiler: { reportDiagnostics: true },
  });
  expect(result.errors.map((error) => error.codeframe ?? error.message)).toEqual([]);
});
