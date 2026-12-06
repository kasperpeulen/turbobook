// What is typed next to a story, as JavaScript a story page can run. The manager compiles it, so a
// story page has no compiler, and code that does not compile is never sent.
// The compiler is Sucrase, as in react-live: it takes the types out and turns JSX into calls. It is
// asked for when something is first typed.
import { transform } from 'sucrase';

/**
 * `code` as one expression whose value is a render function, or nothing when it does not compile.
 * `jsx`: the code is one piece of JSX, and the function is the one that returns it. Otherwise the
 * code is the function. Its JSX is a call of a name the story page gives (`__turbobook.createElement`,
 * with a tag's children after its props: the renderer's own, `PreviewRenderer.jsx`), as every other
 * name of the code is one the page gives: the manager does not know the project's renderer. Where a mistake is, Sucrase does
 * not say usefully: the editor's own parser does (`mistakeLine` of `code-mirror.ts`).
 */
export function compile(code: string, jsx: boolean): string | undefined {
  try {
    // The closing parenthesis on a line of its own: the code may end in a comment.
    return transform(`(${jsx ? '() => ' : ''}${code}\n)`, {
      transforms: ['typescript', 'jsx'],
      jsxPragma: '__turbobook.createElement',
      jsxFragmentPragma: '__turbobook.Fragment',
      production: true,
    }).code;
  } catch {
    return undefined;
  }
}
