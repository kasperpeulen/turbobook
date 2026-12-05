// Which renderer a project uses. A project says it once, with the import a CSF4 preview file has to
// have anyway: `import { definePreview } from '@turbobook/vue'`. Node follows that import to its
// package and loads the package's half for Node, `<package>/node`, as Storybook loads a framework's
// `<framework>/preset` (there from a string in `main.ts`; here the import is the declaration).
import { readFile } from 'node:fs/promises';
import { createRequire, findPackageJSON } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { parseSync } from 'vite';

import type { Prop } from '../src/shared/contracts.ts';

/** A renderer's half in Node: what the server cannot know without knowing the framework. */
export type Renderer = {
  /** A component's props and its description, read from its source without running it: Controls rows and docs pages have them before any story has run. */
  component(
    file: string,
    exportName: string,
    root: string,
  ): Promise<{ description: string; props: Prop[] }>;
  /**
   * How the stories of a file are drawn, as code a reader can take over: by story id, the source of
   * a declaration named after the story (`const Primary = () => <Button primary />;`), with the
   * story's args written into it. Read from the file without running it. `title` is the title its
   * stories have in the index. A renderer without it has no such code, and a story of it is shown
   * as it is written.
   */
  snippets?(file: string, title: string): Promise<Record<string, string>>;
};

/** The project's renderer: its package (the author's JSX in a docs page is compiled against it) and its half for Node. */
export type ProjectRenderer = { name: string; node: Renderer };

/** The module the preview file imports `definePreview` from, under whatever name it gives it here. The file is parsed, not run. */
export function definePreviewSource(file: string, code: string): string | undefined {
  const { staticImports } = parseSync(file, code, {
    lang: path.extname(file).slice(1) as 'ts' | 'tsx' | 'js' | 'jsx',
  }).module;
  return staticImports.find((statement) =>
    statement.entries.some(
      (entry) => entry.importName.kind === 'Name' && entry.importName.name === 'definePreview',
    ),
  )?.moduleRequest.value;
}

/** Follows the preview file's import of `definePreview` to its package, and loads `<package>/node`. */
export async function findRenderer(
  previewFile: string | undefined,
): Promise<ProjectRenderer | undefined> {
  if (!previewFile) return;
  const source = definePreviewSource(previewFile, await readFile(previewFile, 'utf8'));
  if (!source) return;
  const manifest = findPackageJSON(source, pathToFileURL(previewFile));
  if (!manifest)
    throw new Error(
      `${previewFile} imports definePreview from "${source}", and that is in no package.`,
    );
  const { name } = JSON.parse(await readFile(manifest, 'utf8')) as { name: string };
  const node = createRequire(manifest).resolve(`${name}/node`);
  return {
    name,
    node: ((await import(pathToFileURL(node).href)) as { default: Renderer }).default,
  };
}
