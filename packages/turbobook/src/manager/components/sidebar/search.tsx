import { Autocomplete } from '@base-ui/react/autocomplete';
import { CloseIcon, SearchIcon, TrashIcon } from '@storybook/icons';
import { Link } from '@tanstack/react-router';
import Fuse, { type FuseResultMatch } from 'fuse.js/basic';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

import { isLeaf, type Row } from '../../../shared/tree.ts';
import { keyCaps, useShortcuts } from '../../shortcuts.ts';
import type { To } from '../sidebar.tsx';
import { addRecent, clearRecent, useRecent } from './recent.ts';

/** A row that can be found, where it is in the tree, and the page it leads to. */
type Item = { row: Row; name: string; path: string; parent?: Row; target: Row; ranges?: Ranges };
type Range = readonly [from: number, to: number];
type Ranges = { name: Range[]; path: Range[] };

const MAX_RESULTS = 50;

/** Components and pages, each with the names of the branches above it. A component leads to its first page. */
function toItems(rows: Row[]): Item[] {
  const items: Item[] = [];
  const above: Row[] = [];
  rows.forEach((row, index) => {
    above.length = row[3];
    const shared = {
      row,
      name: row[1],
      path: above.map((branch) => branch[1]).join(' / '),
      parent: above.at(-1),
    };
    above.push(row);
    const next = rows[index + 1];
    if (isLeaf(row)) items.push({ ...shared, target: row });
    else if (row[2] === 'c' && next && isLeaf(next)) items.push({ ...shared, target: next });
  });
  return items;
}

/** Where the words of the query stand in a text. A match that is fuzzy only (a typo) keeps what Fuse reports. */
function rangesIn(text: string, words: string[], fuzzy: readonly Range[] = []): Range[] {
  const lower = text.toLowerCase();
  const literal = words.flatMap((word) => {
    const found: Range[] = [];
    for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + word.length))
      found.push([at, at + word.length - 1]);
    return found;
  });
  return (literal.length > 0 ? literal : [...fuzzy]).sort((a, b) => a[0] - b[0]);
}

/**
 * Fuzzy search. Every word of the query has to be found, in the name or in the path, and the
 * best match comes first. A component that is found stands for its pages.
 */
function search(fuse: Fuse<Item>, query: string): Item[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let found = new Map<Item, { score: number; matches: FuseResultMatch[] }>();
  words.forEach((word, index) => {
    const next: typeof found = new Map();
    for (const { item, score = 0, matches = [] } of fuse.search(word)) {
      const earlier = found.get(item);
      if (index === 0 || earlier)
        next.set(item, {
          score: score + (earlier?.score ?? 0),
          matches: [...(earlier?.matches ?? []), ...matches],
        });
    }
    found = next;
  });
  const listed = new Set<Row>();
  return (
    [...found]
      .sort(([, a], [, b]) => a.score - b.score)
      // A component that is listed stands for its pages: they would only repeat it.
      .filter(([item]) => !(item.parent && listed.has(item.parent)) && listed.add(item.row))
      .map(([item, { matches }]) => {
        const fuzzy = (key: string) =>
          matches.filter((match) => match.key === key).flatMap((match) => match.indices);
        return {
          ...item,
          ranges: {
            name: rangesIn(item.name, words, fuzzy('name')),
            path: rangesIn(item.path, words, fuzzy('path')),
          },
        };
      })
  );
}

function Marked({ text, ranges = [] }: { text: string; ranges?: Range[] }) {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const [from, to] of ranges) {
    if (from < end) continue;
    parts.push(text.slice(end, from), <mark key={from}>{text.slice(from, to + 1)}</mark>);
    end = to + 1;
  }
  return [...parts, text.slice(end)];
}

type Props = {
  /** Every row the tag filter leaves, open or not. */
  rows: Row[];
  current?: string;
  link: (row: Row) => To;
  /** What stands at the end of the field: the tag filter. */
  tools: ReactNode;
  /** The tree, shown while nothing is searched for. */
  children: ReactNode;
};

/** The search field, and under it either what was found or the tree. */
export function Search({ rows, current, link, tools, children }: Props) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const recent = useRecent();
  useShortcuts({
    search: () => {
      input.current?.focus();
      input.current?.select();
    },
  });
  useEffect(() => {
    if (current) addRecent(current);
  }, [current]);

  const items = toItems(rows);
  const searching = query.trim() !== '';
  // The index is built when the first letter is typed, not on every page load, and once: not again
  // at every letter. React Compiler cannot tell that `new Fuse` leaves `items` as it is, so it would
  // build the index again with the rest of what a render works out. `useMemo` keeps it.
  const fuse = useMemo(
    () =>
      searching &&
      new Fuse(items, {
        keys: [
          { name: 'name', weight: 0.6 },
          { name: 'path', weight: 0.3 },
        ],
        // One wrong letter in four is still a match. Where a match stands hardly matters (a path
        // is long), but the earlier the better; how long the text around it is does not matter.
        threshold: 0.25,
        distance: 1000,
        ignoreFieldNorm: true,
        includeScore: true,
        includeMatches: true,
      }),
    [items, searching],
  );
  const found = fuse ? search(fuse, query) : [];
  const opened = recent
    .filter((id) => id !== current)
    .flatMap((id) => items.find((item) => item.row[0] === id) ?? []);
  // With the field in focus and nothing typed, the pages opened last stand in for the tree.
  const listed = searching ? found.slice(0, MAX_RESULTS) : focused ? opened : [];
  const showList = searching || listed.length > 0;

  const leave = () => {
    setQuery('');
    input.current?.blur();
  };
  // Escape empties the field first, and leaves it when it is empty.
  const escape = () => (query ? setQuery('') : input.current?.blur());

  return (
    <Autocomplete.Root
      inline
      open
      items={listed}
      filter={null}
      autoHighlight={searching}
      value={query}
      // Choosing an item goes to its page (it is a link). The field does not take the item's name.
      onValueChange={(value, { reason }) => reason !== 'item-press' && setQuery(value)}
      itemToStringValue={(item: Item) => item.name}
    >
      <div className="px-3 pb-4">
        <Autocomplete.InputGroup className="turbobook-search">
          <SearchIcon aria-hidden="true" />
          <Autocomplete.Input
            ref={input}
            placeholder={focused ? 'Type to find...' : 'Find components'}
            aria-label="Find components"
            // The library says "expanded" for as long as the list is part of the page. To a screen
            // reader the field is expanded while there is a list, which it names by the list's id.
            aria-expanded={showList}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(event) => event.key === 'Escape' && escape()}
          />
          {query ? (
            <Autocomplete.Clear aria-label="Clear search">
              <CloseIcon />
            </Autocomplete.Clear>
          ) : (
            !focused && <kbd>{keyCaps('search')}</kbd>
          )}
          {tools}
        </Autocomplete.InputGroup>
      </div>
      {showList && (
        <div className="turbobook-results">
          {!searching && (
            <div className="text-muted-foreground mb-1 flex h-7 items-center justify-between text-[11px] font-bold tracking-[0.16em] uppercase">
              Recently opened
              {/* Not a tab stop, and no blur on a press: the list would be gone before the click. */}
              <button
                type="button"
                aria-label="Clear recently opened"
                className="turbobook-icon-button"
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={clearRecent}
              >
                <TrashIcon />
              </button>
            </div>
          )}
          <Autocomplete.List
            id={list}
            aria-label={searching ? 'Search results' : 'Recently opened'}
          >
            {(item: Item) => (
              // The arrow keys choose a result, from the field. So a result is not a stop for the Tab key.
              <Autocomplete.Item
                key={item.row[0]}
                value={item}
                className="turbobook-result"
                data-type={item.row[2]}
                render={<Link {...link(item.target)} tabIndex={-1} />}
                onClick={leave}
              >
                <span className="truncate">
                  <Marked text={item.name} ranges={item.ranges?.name} />
                </span>
                {item.path && (
                  <span className="turbobook-result-path">
                    <Marked text={item.path} ranges={item.ranges?.path} />
                  </span>
                )}
              </Autocomplete.Item>
            )}
          </Autocomplete.List>
          <Autocomplete.Empty className="px-2 pt-2 text-center empty:hidden">
            <strong className="block text-[14px]">No components found</strong>
            <span className="text-muted-foreground text-[12px]">
              Find components by name or path.
            </span>
          </Autocomplete.Empty>
          {found.length > MAX_RESULTS && (
            <p className="text-muted-foreground px-2 py-2 text-[12px]">
              {found.length - MAX_RESULTS} more. Type more to narrow it down.
            </p>
          )}
        </div>
      )}
      {/* The tree stays on the page while a list stands in for it, so it is where it was afterwards. */}
      <div className="contents" hidden={showList}>
        {children}
      </div>
    </Autocomplete.Root>
  );
}
