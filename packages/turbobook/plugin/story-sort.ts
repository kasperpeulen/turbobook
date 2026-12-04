// The order of the sidebar a project asks for: Storybook's `storySorts`, ported from its
// `shared/story-index/storySort.ts` and `sortStories.ts`, so a sorter moves over as it is. It is a
// value of `vite.config.ts`, so it runs in Node, where the index is built: a comparator can be any
// function. Storybook's is internal, so it is ported here rather than imported.
import type {
  SortEntry,
  StorySort,
  StorySortComparator,
  StorySortObject,
} from '../src/shared/contracts.ts';

const SEPARATOR = /\s*\/\s*/;

/** Storybook's sort object as a comparator: `order`, with nested lists and `'*'`, then `method`. */
export const storySort =
  (options: StorySortObject = {}): StorySortComparator =>
  (a, b) => {
    // Pages of one title keep the order they have, unless names count too.
    if (a.title === b.title && !options.includeNames) return 0;
    const method = options.method ?? 'configure';
    let order = options.order ?? [];
    const partsA = a.title.trim().split(SEPARATOR);
    const partsB = b.title.trim().split(SEPARATOR);
    if (options.includeNames) {
      partsA.push(a.name);
      partsB.push(b.name);
    }
    for (let depth = 0; partsA[depth] || partsB[depth]; depth++) {
      // The shorter title comes first.
      if (!partsA[depth]) return -1;
      if (!partsB[depth]) return 1;
      const nameA = partsA[depth];
      const nameB = partsB[depth];
      if (nameA !== nameB) {
        let indexA = order.indexOf(nameA);
        let indexB = order.indexOf(nameB);
        const wildcard = order.indexOf('*');
        if (indexA !== -1 || indexB !== -1) {
          // A name the list does not have stands where `'*'` is, or after the others.
          if (indexA === -1) indexA = wildcard !== -1 ? wildcard : order.length;
          if (indexB === -1) indexB = wildcard !== -1 ? wildcard : order.length;
          return indexA - indexB;
        }
        if (method === 'configure') return 0;
        return nameA.localeCompare(nameB, options.locales, {
          numeric: true,
          sensitivity: 'accent',
        });
      }
      // The same name: the list nested after it, or after `'*'`, orders what is under it.
      let index = order.indexOf(nameA);
      if (index === -1) index = order.indexOf('*');
      const nested = order[index + 1];
      order = index !== -1 && Array.isArray(nested) ? nested : [];
    }
    return 0;
  };

const toComparator = (sort: StorySort): StorySortComparator =>
  typeof sort === 'function' ? sort : storySort(Array.isArray(sort) ? { order: sort } : sort);

/** The sorters as one comparator: each breaks the ties of those before it. A comparator that returns nothing is a tie, as in `Array.sort`. */
export function combineStorySorts(sorts: StorySort[]): StorySortComparator {
  const comparators = sorts.map(toComparator);
  return (a: SortEntry, b: SortEntry) => {
    for (const compare of comparators) {
      const result = Number(compare(a, b)) || 0;
      if (result !== 0) return result;
    }
    return 0;
  };
}
