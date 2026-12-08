// How a component is put together of others, as its meta says with `subcomponents`: a tree of JSX
// that is read as a pattern, place by place. Elements next to each other are each there once, in
// that order; `<Many>` is there once or more, `<OneOf>` is one of what it holds, `<Optional>` may
// be left out, and a fragment is a group. An element that holds nothing in the tree says nothing
// of what it holds.
//
// It is data here, as the server read it from the story's file (`story-index.ts`), and what
// follows from it: which element of the tree an element of a story's code is, and what can be
// put in it, taken out of it or put in another's place so that it is still put together as the
// tree says. Nothing here reads code.

/** An element of the tree. `parts`: what stands between its tags, in order; nothing when the tree does not say. */
export type Subcomponent = {
  is: 'element';
  name: string;
  /** What its tag gives it in the tree, as it is written there: an example, for what must be given. */
  attributes: string;
  /** The text between its tags in the tree, when that is all there is. */
  text?: string;
  parts: Part[];
};
/** `group`: a fragment, what it holds as one. Of `oneOf`, each part is one of the choices. */
export type Part = Subcomponent | { is: 'many' | 'oneOf' | 'optional' | 'group'; parts: Part[] };

/** Every way a row of parts can be the names from `from` on: where it ends, and the element each name is. */
function* ways(
  parts: Part[],
  names: string[],
  from: number,
): Generator<{ to: number; as: Subcomponent[] }> {
  const [part, ...rest] = parts;
  if (!part) return yield { to: from, as: [] };
  for (const first of one(part, names, from))
    for (const others of ways(rest, names, first.to))
      yield { to: others.to, as: [...first.as, ...others.as] };
}

function* one(
  part: Part,
  names: string[],
  from: number,
): Generator<{ to: number; as: Subcomponent[] }> {
  switch (part.is) {
    case 'element':
      if (names[from] === part.name) yield { to: from + 1, as: [part] };
      return;
    case 'group':
      return yield* ways(part.parts, names, from);
    case 'optional':
      yield* ways(part.parts, names, from);
      return yield { to: from, as: [] };
    case 'oneOf':
      for (const choice of part.parts) yield* one(choice, names, from);
      return;
    case 'many':
      for (const once of ways(part.parts, names, from)) {
        // Once more of nothing is no more.
        if (once.to > from)
          for (const more of one(part, names, once.to))
            yield { to: more.to, as: [...once.as, ...more.as] };
        yield once;
      }
  }
}

/** The element of the tree each name is, when the names are what the parts say, and nothing when they are not. */
function fit(parts: Part[], names: string[]): Subcomponent[] | undefined {
  for (const way of ways(parts, names, 0)) if (way.to === names.length) return way.as;
}

/** The elements a row of parts can hold itself: not what those hold. */
const elementsOf = (parts: Part[]): Subcomponent[] =>
  parts.flatMap((part) => (part.is === 'element' ? [part] : elementsOf(part.parts)));

/**
 * The element of the tree that an element of the code is: by the names of the elements it is in,
 * outermost first, and its own. The tree starts where the code first names its root, and from
 * there every name is the first element of that name the one before can hold. So an element that
 * holds other things in another place (a row of a table's head, and of its body) is found by where it is.
 */
export function placeOf(root: Subcomponent, names: string[]): Subcomponent | undefined {
  const start = names.indexOf(root.name);
  if (start === -1) return undefined;
  let place: Subcomponent | undefined = root;
  for (const name of names.slice(start + 1)) {
    place = elementsOf(place.parts).find((element) => element.name === name);
    if (!place) return undefined;
  }
  return place;
}

/** Something that can be put in: its name, before which of what is held (after the last, when that is their number), and the element of the tree it is. */
export type Addition = { name: string; index: number; as: Subcomponent };
export type Steps = {
  /** Whether what is held is what the tree says. */
  fits: boolean;
  /** What can be put in, each name once: at the last place it can stand. */
  add: Addition[];
  /** Of each that is held: whether it can be taken out, and what can stand in its place. */
  held: { remove: boolean; swap: Addition[] }[];
};

/**
 * What can be done to what an element holds, one step at a time, so that it is then put together
 * as the tree says: the steps are found by trying each, so every part of a pattern has them
 * without a rule of its own. `names`: the elements it holds, in order. What the place cannot hold
 * at all (a `div` between its parts) is passed by: the tree says nothing of it.
 */
export function stepsOf(place: Subcomponent, names: string[]): Steps {
  const known = elementsOf(place.parts);
  const candidates = [...new Set(known.map((element) => element.name))];
  // Where each name the tree knows stands among all that is held.
  const at = names.flatMap((name, index) => (candidates.includes(name) ? [index] : []));
  const own = at.map((index) => names[index]);
  const tried = (next: string[], index: number, name: string): Addition[] => {
    const as = fit(place.parts, next)?.[index];
    return as ? [{ name, index: at[index] ?? names.length, as }] : [];
  };
  const add = candidates.flatMap((name) =>
    // From the end: where one more is most often meant.
    own
      .map((_, index) => index)
      .concat(own.length)
      .toReversed()
      .flatMap((index) => tried(own.toSpliced(index, 0, name), index, name))
      .slice(0, 1),
  );
  const held = names.map((name, index) => {
    const position = at.indexOf(index);
    if (position === -1) return { remove: false, swap: [] };
    return {
      remove: fit(place.parts, own.toSpliced(position, 1)) !== undefined,
      swap: candidates
        .filter((other) => other !== name)
        .flatMap((other) => tried(own.toSpliced(position, 1, other), position, other)),
    };
  });
  return { fits: fit(place.parts, own) !== undefined, add, held };
}

/** The least a row of parts must hold: each element once, one of many, the first of a choice, and nothing that may be left out. */
const least = (parts: Part[]): Subcomponent[] =>
  parts.flatMap((part) => {
    switch (part.is) {
      case 'element':
        return [part];
      case 'optional':
        return [];
      case 'oneOf':
        return least(part.parts.slice(0, 1));
      default:
        return least(part.parts);
    }
  });

/** An element of the tree as code: its tag as the tree writes it, around the least it must hold. Its lines are indented by two. */
export function codeOf(element: Subcomponent): string {
  const open = `<${element.name}${element.attributes}`;
  const inner = least(element.parts).map(codeOf);
  if (inner.length === 0)
    return element.text === undefined ? `${open} />` : `${open}>${element.text}</${element.name}>`;
  const lines = inner.flatMap((code) => code.split('\n')).map((line) => `  ${line}`);
  return [`${open}>`, ...lines, `</${element.name}>`].join('\n');
}
