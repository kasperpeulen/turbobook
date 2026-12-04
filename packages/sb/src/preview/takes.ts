/**
 * What a play function or a hook takes from its context, by name, read from the parameter it
 * destructures: `({ mount, args })` takes `mount` and `args`. What a function takes can only be
 * read from its source, which is how Vitest and Playwright find a test's fixtures too.
 * Nothing: the function takes its context whole (`(context) => …`, or a `...rest` of it), so it
 * may use all of it.
 *
 * Like theirs, the reading is strict. It knows names, comments, texts and brackets, and that is
 * all a parameter needs. Source it cannot read is an error that says so: a guess would hand a play
 * function a story that is already shown, or a hook no tools, and nothing would say why.
 */
export function taken(fn: (...args: never[]) => unknown): Set<string> | undefined {
  const source = fn.toString();
  const unreadable = (why: string) =>
    new Error(`Cannot read what this function takes from its context: ${why}. Name what it takes in its first parameter, ({ canvas, expect }) => …, and give a default in its body.\n\n  ${source.slice(0, 200)}`);
  if (/\{\s*\[native code\]\s*\}$/.test(source)) throw unreadable('it is bound or built in, so it has no source. Wrap it: (context) => fn(context)');

  /** The index after what starts at `at`: a comment, a text, or brackets with all that is in them. Of anything else, the next index. */
  const past = (at: number): number => {
    const char = source[at];
    if (char === undefined) throw unreadable('its parameter does not end');
    if (source.startsWith('//', at)) return source.indexOf('\n', at) + 1 || source.length;
    if (source.startsWith('/*', at)) return source.indexOf('*/', at) + 2;
    if (char === '/') throw unreadable('a `/` in its parameter is a division or the start of a pattern, and only a parser can tell which');
    if (`'"\``.includes(char)) {
      let i = at + 1;
      for (; source[i] !== char; i++) {
        if (source[i] === undefined) throw unreadable('a text in its parameter does not end');
        if (source[i] === '\\') i++;
        // A template has code in it, which has brackets and texts of its own.
        else if (char === '`' && source.startsWith('${', i)) i = past(i + 1) - 1;
      }
      return i + 1;
    }
    const closing = { '(': ')', '[': ']', '{': '}' }[char];
    if (!closing) return at + 1;
    let i = at + 1;
    while (source[i] !== closing) i = past(i);
    return i + 1;
  };
  const blank = (at: number) => {
    while (/\s/.test(source[at] ?? '') || source.startsWith('//', at) || source.startsWith('/*', at)) at = past(at);
    return at;
  };

  // Up to its parameters: `async`, `function`, a name. An arrow function with one parameter can do without brackets.
  const head = /^(?:async\s*)?(?:function\s*\*?\s*|\*\s*)?[\w$]*\s*(\(|=>)/.exec(source);
  if (!head) throw unreadable('it is not written as a function, an arrow function or a method');
  if (head[1] === '=>') return undefined;
  let at = blank(head[0].length);
  if (source[at] === ')') return new Set();
  // A parameter with a name of its own, or a list: the context whole.
  if (source[at] !== '{') return undefined;

  const names = new Set<string>();
  const name = /[\w$]+/y;
  for (at = blank(at + 1); source[at] !== '}'; at = blank(at)) {
    if (source.startsWith('...', at)) return undefined;
    name.lastIndex = at;
    const [found] = name.exec(source) ?? [];
    if (!found) throw unreadable('a key in its parameter is not a plain name');
    names.add(found);
    // What it is taken as: another name, a deeper pattern, a default. All of it, up to the next comma.
    for (at += found.length; source[at] !== ',' && source[at] !== '}'; ) at = past(at);
    if (source[at] === ',') at++;
  }
  return names;
}
