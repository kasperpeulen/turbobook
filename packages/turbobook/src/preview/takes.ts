/**
 * What a play function or a hook takes from its context, by name, read from the parameter it
 * destructures: `({ mount, args })` takes `mount` and `args`. What a function takes can only be
 * read from its source, which is how Vitest and Playwright find a test's fixtures too.
 * Nothing: the function takes its context whole (`(context) => …`, or a `...rest` of it), so it
 * may use all of it.
 */
export function taken(fn: (...args: never[]) => unknown): Set<string> | undefined {
  // Without its comments: Vite's dev server leaves them in. An arrow function without brackets has a `=` before its first bracket.
  const source = fn.toString().replace(/\/\*[^]*?\*\/|\/\/.*$/gm, '');
  if (/^[^(=]*\(\s*\)/.test(source)) return new Set();
  const [, rest] = /^[^(=]*\(\s*\{(.*)$/s.exec(source) ?? [];
  if (rest === undefined) return undefined;
  const names = [''];
  let depth = 0;
  for (const char of rest) {
    if ('{['.includes(char)) depth++;
    else if ('}]'.includes(char) && depth-- === 0) break;
    if (depth > 0) continue;
    if (char === ',') names.push('');
    else names[names.length - 1] += char;
  }
  const found = names.map((name) => name.split(/[:=]/)[0].trim()).filter(Boolean);
  return found.some((name) => name.startsWith('...')) ? undefined : new Set(found);
}
