// The React renderer's half in Node: what a React component's props are, read from its TypeScript
// types without running it. The plugin finds this file by following the preview file's import of
// `definePreview` to this package. It wraps Storybook's own React component meta extractor, which is
// not public API: it is reached through an internal hook of the published `@storybook/react` preset,
// which only takes the component-meta path when `features.docgenServer` is on.
import path from 'node:path';

import type { Prop, PropKind } from 'turbobook/contracts';
import type { Renderer } from 'turbobook/vite';
import ts from 'typescript';

type ArgType = {
  name: string;
  description?: string;
  type?: { name: string; required?: boolean; value?: unknown };
  table?: { type?: { summary?: string }; defaultValue?: { summary?: string } };
  options?: string[];
};

/** Storybook's own, for one story file: by story id, what it could write of each story without running it. */
type StoryDocs = {
  extract(input: {
    entry: object;
  }): Promise<{ stories: Record<string, { snippet?: string }> } | undefined>;
};

let preset: Promise<{
  internal_getArgTypesData: (
    input: unknown,
    options: object,
  ) => Promise<Record<string, ArgType> | null>;
  experimental_storyDocsProvider: (next: StoryDocs, options: object) => Promise<StoryDocs>;
}>;
let storyDocs: Promise<StoryDocs> | undefined;
const presets = {
  apply: async (name: string, fallback: unknown) =>
    name === 'features' ? { docgenServer: true } : fallback,
};

/** The props of an exported React component, read from its TypeScript types. */
async function props(file: string, exportName: string, configDir: string): Promise<Prop[]> {
  // @ts-expect-error The preset ships no types: it is an internal entry.
  preset ??= import('@storybook/react/preset');
  const { internal_getArgTypesData } = await preset;
  const argTypes = await internal_getArgTypesData(null, {
    componentFilePath: file,
    componentExportName: exportName,
    presets,
    configDir,
  });
  return Object.values(argTypes ?? {}).map((argType) => ({
    name: argType.name,
    description: argType.description ?? '',
    required: argType.type?.required ?? false,
    type: argType.table?.type?.summary ?? argType.type?.name ?? 'unknown',
    kind: (argType.type?.name ?? 'other') as PropKind,
    options:
      argType.options ??
      (Array.isArray(argType.type?.value)
        ? (argType.type.value as unknown[]).map(String)
        : undefined),
    defaultValue: argType.table?.defaultValue?.summary,
  }));
}

/** The doc comment on a component's declaration. Component meta reports props; this is the one thing it leaves out. */
function description(file: string, exportName: string): string {
  const source = ts.createSourceFile(
    file,
    ts.sys.readFile(file) ?? '',
    ts.ScriptTarget.Latest,
    true,
  );
  let description = '';
  const visit = (node: ts.Node) => {
    const named =
      (ts.isVariableStatement(node) &&
        node.declarationList.declarations.some((d) => d.name.getText() === exportName)) ||
      ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) &&
        node.name?.text === exportName);
    if (named) {
      description = ts
        .getJSDocCommentsAndTags(node)
        .filter(ts.isJSDoc)
        .map((doc) => ts.getTextOfJSDocComment(doc.comment) ?? '')
        .join('\n');
    }
  };
  source.forEachChild(visit);
  return description;
}

/**
 * The code of each story of a file, written by Storybook's own story docs: the service that gives
 * its docs pages their snippets, which reads the story file and runs nothing. Reached through the
 * same preset as the props above, and as little public.
 */
async function snippets(file: string, title: string): Promise<Record<string, string>> {
  // @ts-expect-error The preset ships no types: it is an internal entry.
  preset ??= import('@storybook/react/preset');
  storyDocs ??= preset.then(({ experimental_storyDocsProvider }) =>
    experimental_storyDocsProvider({ extract: async () => undefined }, { presets }),
  );
  // It finds the file from the folder the process runs in.
  const importPath = `./${path.relative(process.cwd(), file).split(path.sep).join('/')}`;
  const found = await (
    await storyDocs
  ).extract({ entry: { type: 'story', id: '', name: '', title, importPath, tags: [] } });
  return Object.fromEntries(
    Object.entries(found?.stories ?? {}).flatMap(([id, { snippet }]) =>
      snippet ? [[id, snippet]] : [],
    ),
  );
}

export default {
  snippets,
  component: async (file, exportName, root) => ({
    description: description(file, exportName),
    props: await props(file, exportName, path.join(root, '.turbobook')),
  }),
} satisfies Renderer;
