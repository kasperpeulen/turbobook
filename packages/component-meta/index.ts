// The seam around Storybook's React component meta extractor (TypeScript-based, runs on the server).
// It is not public API: this reaches it through an internal hook of the published `@storybook/react`
// preset, which only takes the component-meta path when `features.docgenServer` is on.
import ts from 'typescript';

export type Prop = {
  name: string;
  description: string;
  required: boolean;
  /** The type as written, e.g. `'small' | 'medium' | 'large'`. */
  type: string;
  /** The kind of value, which decides the control: `boolean`, `string`, `number`, `enum`, `function`, `object`, ... */
  kind: string;
  options?: string[];
  defaultValue?: string;
};

type ArgType = {
  name: string;
  description?: string;
  type?: { name: string; required?: boolean; value?: unknown };
  table?: { type?: { summary?: string }; defaultValue?: { summary?: string } };
  options?: string[];
};

let preset: Promise<{ internal_getArgTypesData: (input: unknown, options: object) => Promise<Record<string, ArgType> | null> }>;
const presets = { apply: async (name: string, fallback: unknown) => (name === 'features' ? { docgenServer: true } : fallback) };

/** The props of an exported React component, read from its TypeScript types. */
export async function getProps(file: string, exportName: string, configDir: string): Promise<Prop[]> {
  // @ts-expect-error The preset ships no types: it is an internal entry.
  preset ??= import('@storybook/react/preset');
  const { internal_getArgTypesData } = await preset;
  const argTypes = await internal_getArgTypesData(null, { componentFilePath: file, componentExportName: exportName, presets, configDir });
  return Object.values(argTypes ?? {}).map((argType) => ({
    name: argType.name,
    description: argType.description ?? '',
    required: argType.type?.required ?? false,
    type: argType.table?.type?.summary ?? argType.type?.name ?? 'unknown',
    kind: argType.type?.name ?? 'other',
    options: argType.options ?? (Array.isArray(argType.type?.value) ? (argType.type.value as unknown[]).map(String) : undefined),
    defaultValue: argType.table?.defaultValue?.summary,
  }));
}

/** The doc comment on a component's declaration. Component meta reports props; this is the one thing it leaves out. */
export function getDescription(file: string, exportName: string): string {
  const source = ts.createSourceFile(file, ts.sys.readFile(file) ?? '', ts.ScriptTarget.Latest, true);
  let description = '';
  const visit = (node: ts.Node) => {
    const named = (ts.isVariableStatement(node) && node.declarationList.declarations.some((d) => d.name.getText() === exportName)) ||
      ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name?.text === exportName);
    if (named) {
      description = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc).map((doc) => ts.getTextOfJSDocComment(doc.comment) ?? '').join('\n');
    }
  };
  source.forEachChild(visit);
  return description;
}
