// What a reader is shown of a story, and may edit: how it is drawn, as one expression. A renderer
// writes a story's code as a declaration named after the story (`Renderer.snippets`), which is a
// whole example to copy into a file. Next to the story itself its name says nothing, so here it is
// the expression alone: the JSX when the story takes nothing and is one piece of JSX, the function
// otherwise.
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
