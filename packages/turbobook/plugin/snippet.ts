// What a reader is shown of a story, and may edit: how it is drawn, as one expression. A renderer
// writes a story's code as a declaration named after the story (`Renderer.snippets`), which is a
// whole example to copy into a file. Next to the story itself its name says nothing, so here it is
// the expression alone: the JSX when the story takes nothing and is one piece of JSX, the function
// otherwise.
import { format, type FormatConfig } from 'oxfmt';
import { parseSync } from 'vite';

/** `jsx`: the code is a piece of JSX. Otherwise it is a function that draws the story. */
export type Snippet = { code: string; jsx: boolean };

/** Code that stood somewhere in other code, as it reads by itself: its first line starts where it starts, so the others give up what they were indented by. */
function dedent(text: string) {
  const [first, ...rest] = text.split('\n');
  const indent = Math.min(
    ...rest.filter((line) => line.trim() !== '').map((line) => /^[ \t]*/.exec(line)![0].length),
  );
  return [first, ...rest.map((line) => line.slice(Number.isFinite(indent) ? indent : 0))].join(
    '\n',
  );
}

/** The expression of a declaration a renderer wrote, or nothing when it wrote something else. */
export function expressionOf(declaration: string): Snippet | undefined {
  const { program, errors } = parseSync('snippet.tsx', declaration, { preserveParens: false });
  const [statement] = program.body;
  if (errors.length > 0 || program.body.length !== 1) return undefined;
  // `function Primary() { … }` is an expression as it stands.
  if (statement.type === 'FunctionDeclaration') return { code: declaration.trim(), jsx: false };
  const init =
    statement.type === 'VariableDeclaration' ? statement.declarations[0]?.init : undefined;
  if (!init) return undefined;
  const body =
    init.type === 'ArrowFunctionExpression' && init.params.length === 0 ? init.body : undefined;
  const jsx = body?.type === 'JSXElement' || body?.type === 'JSXFragment';
  const shown = jsx ? body : init;
  return { code: dedent(declaration.slice(shown.start, shown.end)), jsx };
}

/**
 * How wide code is written, in columns: where there is room for it, and where there is not (a
 * phone, a panel at the side). The manager shows the one that fits where the code stands.
 */
export const WIDE = 80;
export const NARROW = 40;

/**
 * An expression as the project's formatter writes it, `width` columns wide. `config` is the
 * project's own (`TurbobookOptions.format`). It is formatted as the statement it would be in a
 * file, and is that without its semicolon. Code the formatter cannot read stays as it is.
 */
export async function formatted(code: string, width: number, config?: FormatConfig) {
  const { code: written, errors } = await format('story.tsx', `(${code});`, {
    ...config,
    printWidth: width,
    // Without it a statement that starts with `(` or `<` is written with a semicolon before it.
    semi: true,
  });
  return errors.length > 0 ? code : written.trimEnd().replace(/;$/, '');
}

/**
 * What a story file imports under a name JSX reads as a component (it starts with a capital), and
 * where from: `Button` of `import { Button } from './button.tsx'`. Not a type, which has no value,
 * and not a namespace, which is no component.
 */
export function componentImports(code: string) {
  const { program } = parseSync('story.tsx', code);
  return program.body.flatMap((statement) =>
    statement.type !== 'ImportDeclaration' || statement.importKind === 'type'
      ? []
      : statement.specifiers.flatMap((specifier) =>
          specifier.type === 'ImportNamespaceSpecifier' ||
          (specifier.type === 'ImportSpecifier' && specifier.importKind === 'type') ||
          !/^[A-Z]/.test(specifier.local.name)
            ? []
            : [
                {
                  local: specifier.local.name,
                  imported:
                    specifier.type === 'ImportDefaultSpecifier'
                      ? 'default'
                      : specifier.imported.type === 'Identifier'
                        ? specifier.imported.name
                        : specifier.imported.value,
                  source: statement.source.value,
                },
              ],
        ),
  );
}
