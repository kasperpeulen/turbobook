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

/** Where something can end among the names, and for each such place the element each name is, one way to get there. */
type Ends = Map<number, Subcomponent[]>;

/**
 * Reads names against parts. What a part can be from a place on is worked out once, and one way
 * is kept per place it can end at, so a pattern that can be read in many ways (a row of rows) is
 * read as fast as one that cannot. `loose`: an element may be missing, which is how code reads
 * that is on its way to being put together.
 */
function reader(names: string[], loose: boolean) {
  const known = new Map<Part, Map<number, Ends>>();
  const row = (parts: Part[], from: number): Ends =>
    parts.reduce<Ends>(
      (ends, part) => {
        const next: Ends = new Map();
        for (const [at, as] of ends)
          for (const [to, more] of one(part, at)) if (!next.has(to)) next.set(to, [...as, ...more]);
        return next;
      },
      new Map([[from, []]]),
    );
  const one = (part: Part, from: number): Ends => {
    const before = known.get(part)?.get(from);
    if (before) return before;
    const ends = read(part, from);
    known.set(part, (known.get(part) ?? new Map<number, Ends>()).set(from, ends));
    return ends;
  };
  const read = (part: Part, from: number): Ends => {
    switch (part.is) {
      case 'element': {
        const ends: Ends = new Map();
        if (names[from] === part.name) ends.set(from + 1, [part]);
        if (loose) ends.set(from, []);
        return ends;
      }
      case 'group':
        return row(part.parts, from);
      case 'optional': {
        const ends = new Map(row(part.parts, from));
        return ends.has(from) ? ends : ends.set(from, []);
      }
      case 'oneOf': {
        const ends: Ends = new Map();
        for (const choice of part.parts)
          for (const [to, as] of one(choice, from)) if (!ends.has(to)) ends.set(to, as);
        return ends;
      }
      case 'many': {
        // Once, and from where that ends once more, for as long as that gets further.
        const ends: Ends = new Map();
        const todo: [number, Subcomponent[]][] = [[from, []]];
        for (let next = todo.pop(); next; next = todo.pop()) {
          const [at, as] = next;
          for (const [to, more] of row(part.parts, at)) {
            if (ends.has(to)) continue;
            ends.set(to, [...as, ...more]);
            // Once more of nothing is no more.
            if (to > at) todo.push([to, ends.get(to)!]);
          }
        }
        return ends;
      }
    }
  };
  return row;
}

/** The element of the tree each name is, when the names are what the parts say, and nothing when they are not. */
const fit = (parts: Part[], names: string[], loose = false): Subcomponent[] | undefined =>
  reader(names, loose)(parts, 0).get(names.length);

/** The elements a row of parts can hold itself: not what those hold. */
const elementsOf = (parts: Part[]): Subcomponent[] =>
  parts.flatMap((part) => (part.is === 'element' ? [part] : elementsOf(part.parts)));

/**
 * The element of the tree that an element of the code is: by the names of the elements it is in,
 * outermost first, and its own. The tree starts where the code names its root, the innermost
 * time that leads somewhere, and from there every name is the first element of that name the one
 * before can hold. So an element that holds other things in another place (a row of a table's
 * head, and of its body) is found by where it is. An element around it that the tree does not
 * name (a `div` for the layout) is passed by.
 */
export function placeOf(root: Subcomponent, names: string[]): Subcomponent | undefined {
  const from = (start: number) => {
    let place = root;
    for (const [index, name] of names.slice(start + 1).entries()) {
      const next = elementsOf(place.parts).find((element) => element.name === name);
      // The last name is the element itself: that one has to be there.
      if (!next && index === names.length - start - 2) return undefined;
      place = next ?? place;
    }
    return place;
  };
  for (let start = names.lastIndexOf(root.name); start !== -1;) {
    const place = from(start);
    if (place) return place;
    start = start === 0 ? -1 : names.lastIndexOf(root.name, start - 1);
  }
}

/** Something that can be put in: its name, before which of what is held (after the last, when that is their number), and the element of the tree it is. */
export type Addition = { name: string; index: number; as: Subcomponent };
export type Steps = {
  /**
   * Whether what is held is what the tree says. Nothing when it holds something the tree does
   * not name: what stands in that (a `label` around each item) is not read.
   */
  fits?: boolean;
  /** What can be put in, each name once: at the last place it can stand. */
  add: Addition[];
  /** Of each that is held: whether it can be taken out, and what can stand in its place. */
  held: { remove: boolean; swap: Addition[] }[];
};

/**
 * What can be done to what an element holds, one step at a time, so that it is then put together
 * as the tree says. The steps are found by trying each against the pattern: one more of each
 * name at each place, each one out, each one replaced. So no part of a pattern has a rule of its
 * own. What does not fit yet can also be given what brings it closer: one more that leaves only
 * things missing. `names`: the elements it holds, in order. What the place cannot hold at all (a
 * `div` between its parts) is passed by: the tree says nothing of it.
 */
export function stepsOf(place: Subcomponent, names: string[]): Steps {
  const known = elementsOf(place.parts);
  const candidates = [...new Set(known.map((element) => element.name))];
  // Where each name the tree knows stands among all that is held.
  const at = names.flatMap((name, index) => (candidates.includes(name) ? [index] : []));
  const own = at.map((index) => names[index]);
  const fits = fit(place.parts, own) !== undefined;
  const tried = (next: string[], index: number, name: string, loose = false): Addition[] => {
    const as = fit(place.parts, next, loose)?.[index];
    return as ? [{ name, index: at[index] ?? names.length, as }] : [];
  };
  const add = candidates.flatMap((name) =>
    // From the end: where one more is most often meant.
    own
      .map((_, index) => index)
      .concat(own.length)
      .toReversed()
      .flatMap((index) => tried(own.toSpliced(index, 0, name), index, name, !fits))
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
  return { ...(own.length === names.length && { fits }), add, held };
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

/** An element of the tree as code, to put into a story's: its tag as the tree writes it, around the least it must hold. Its lines are indented by two. */
export function exampleOf(element: Subcomponent): string {
  const open = `<${element.name}${element.attributes}`;
  const inner = least(element.parts).map(exampleOf);
  if (inner.length === 0)
    return element.text === undefined ? `${open} />` : `${open}>${element.text}</${element.name}>`;
  const lines = inner.flatMap((code) => code.split('\n')).map((line) => `  ${line}`);
  return [`${open}>`, ...lines, `</${element.name}>`].join('\n');
}
