/**
 * Whether a play function asks for `mount` in the parameter it destructures: `({ mount, args })`.
 * Then it is called before the story is shown, and shows the story itself. What a function takes
 * can only be read from its source, which is how Vitest and Playwright find a test's fixtures too.
 */
export function takesMount(play: (...args: never[]) => unknown) {
  // Without its comments: Vite's dev server leaves them in. An arrow function without brackets has a `=` before its first bracket.
  const source = play.toString().replace(/\/\*[^]*?\*\/|\/\/.*$/gm, '');
  const [, rest] = /^[^(=]*\(\s*\{(.*)$/s.exec(source) ?? [];
  if (rest === undefined) return false;
  const names = [''];
  let depth = 0;
  for (const char of rest) {
    if ('{['.includes(char)) depth++;
    else if ('}]'.includes(char) && depth-- === 0) break;
    if (depth > 0) continue;
    if (char === ',') names.push('');
    else names[names.length - 1] += char;
  }
  return names.some((name) => name.split(/[:=]/)[0].trim() === 'mount');
}
