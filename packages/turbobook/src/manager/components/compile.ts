// What is typed next to a story, as JavaScript a story page can run. The manager compiles it, so a
// story page has no compiler, and code that does not compile is never sent.
// The compiler is Sucrase, as in react-live: it takes the types out and turns JSX into calls. It is
// asked for with the editor, when code is first shown.
import { transform } from 'sucrase';

/**
 * `code` as a module whose default export is a render function, or nothing when it does not
 * compile. `jsx`: the code is one piece of JSX, and the function is the one that returns it.
 * Otherwise the code is the function. What the JSX is compiled to is asked for by a name the story
 * page answers whatever it is (`preview/edit.ts`): the manager does not know the project's
 * renderer. Where a mistake is, Sucrase does not say usefully: the editor's own parser does
 * (`mistakeLine` of `code-mirror.ts`).
 */
export function compile(code: string, jsx: boolean): string | undefined {
  try {
    return transform(`export default ${jsx ? '() => ' : ''}${code}\n;`, {
      transforms: ['typescript', 'jsx', 'imports'],
      jsxRuntime: 'automatic',
      jsxImportSource: 'turbobook',
      production: true,
    }).code;
  } catch {
    return undefined;
  }
}
