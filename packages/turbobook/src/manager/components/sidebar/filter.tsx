import {
  DeleteIcon,
  DocumentIcon,
  FilterIcon,
  PlayHollowIcon,
  ShareAltIcon,
  StatusFailIcon,
  StatusWarnIcon,
} from '@storybook/icons';
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import type { Status, Statuses } from '../../../shared/contracts.ts';
import {
  bare,
  countStatuses,
  countTags,
  DOCS_TAG,
  isLeftOut,
  LOUD,
  readFilter,
  type Filter as Chosen,
  type Row,
  type Word,
} from '../../../shared/tree.ts';
import type { Search } from '../../session.ts';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu.tsx';

/** The two kinds of page Turbobook itself knows. Every other tag is one somebody wrote on a story. */
const BUILT_IN: { tag: string; label: string; icon: ReactNode }[] = [
  { tag: DOCS_TAG, label: 'Documentation', icon: <DocumentIcon className="text-docs" /> },
  { tag: 'play-fn', label: 'Play', icon: <PlayHollowIcon className="text-story" /> },
];
/** What a run found that needs someone's attention. */
const FOUND: Partial<Record<Status, { label: string; icon: ReactNode }>> = {
  error: { label: 'Errors', icon: <StatusFailIcon className="text-destructive" /> },
  warning: { label: 'Warnings', icon: <StatusWarnIcon className="text-warning" /> },
};

/**
 * The sidebar's filter: by what a run found (a story with an error, or with a warning) and by tag.
 * Each can be asked for, or left out (`!` in the URL, as a story's own tags say it). What is chosen
 * lives in the URL (`?status=` and `?tags=`), so the server renders the filtered tree and a link to
 * a page carries its filter along. It counts in every row and every status, which the browser
 * fetches: until a list is there, what is counted in it has no number yet.
 */
export function Filter({ rows, statuses }: { rows?: Row[]; statuses?: Statuses }) {
  const chosen = readFilter(useSearch({ strict: false }));
  const navigate = useNavigate();
  const counts = rows && countTags(rows);
  const found = rows && statuses && countStatuses(rows, statuses);
  // The tags somebody wrote: those on a page, and those the URL asks for or leaves out.
  const written = [...new Set([...(counts?.keys() ?? []), ...chosen.tags.map(bare)])]
    .filter((tag) => !BUILT_IN.some((builtIn) => builtIn.tag === tag))
    .sort();

  const choose = (next: Partial<Chosen>) => {
    const { tags, statuses } = { ...chosen, ...next };
    return navigate({
      to: '.',
      search: (previous: Search) => ({
        ...previous,
        tags: tags.join(',') || undefined,
        status: statuses.join(',') || undefined,
      }),
      replace: true,
      resetScroll: false,
    });
  };
  /** The list with `key` asked for, left out, or neither. Its place in the list stays. */
  const set = <T extends string>(list: Word<T>[], key: T, to?: Word<T>): Word<T>[] =>
    list.some((word) => bare(word) === key)
      ? list.flatMap((word) => (bare(word) !== key ? [word] : to ? [to] : []))
      : to
        ? [...list, to]
        : list;
  /**
   * One line of the menu: a checkbox that asks for the pages with it, or for nothing of it, and
   * next to it a button that leaves those pages out instead, or asks for them again. The button
   * shows while the pointer or the keyboard is on the line, as in Storybook, and takes no press
   * while it is not shown: a tap on a phone ticks the line first.
   */
  const item = <T extends string>(
    key: T,
    label: string,
    icon: ReactNode,
    count: number | undefined,
    list: Word<T>[],
    change: (list: Word<T>[]) => void,
  ) => {
    const word = list.find((word) => bare(word) === key);
    const out = word !== undefined && isLeftOut(word);
    return (
      <div key={key} className="group/line relative">
        <DropdownMenuCheckboxItem
          checked={word !== undefined}
          onCheckedChange={(checked) => change(set(list, key, checked ? key : undefined))}
        >
          <span className="flex size-3.5 items-center justify-center">
            {out ? <DeleteIcon /> : icon}
          </span>
          <span className="truncate">
            {label}
            {out && (
              <>
                {' '}
                <span className="text-muted-foreground">(excluded)</span>
              </>
            )}
          </span>
          <span className="text-muted-foreground ml-auto pl-3 tabular-nums">
            {out ? <s>{count}</s> : count}
          </span>
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem
          closeOnClick={false}
          aria-label={`${out ? 'Include' : 'Exclude'} ${label}`}
          className="bg-popover absolute inset-y-0 right-1 my-auto h-6 min-w-16 justify-center px-2 text-[12px] font-bold pointer-events-none opacity-0 group-has-data-highlighted/line:pointer-events-auto group-has-data-highlighted/line:opacity-100"
          onClick={() => change(set(list, key, out ? key : `!${key}`))}
        >
          {out ? 'Include' : 'Exclude'}
        </DropdownMenuItem>
      </div>
    );
  };
  const active = chosen.tags.length + chosen.statuses.length > 0;

  return (
    <DropdownMenu>
      {/* Named as in Storybook, where it filters by tag. */}
      <DropdownMenuTrigger
        className="turbobook-icon-button"
        aria-label="Tag filters"
        data-active={active || undefined}
      >
        <FilterIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60" align="start" alignOffset={-120} sideOffset={8}>
        {LOUD.map((status) =>
          item(
            status,
            FOUND[status]!.label,
            FOUND[status]!.icon,
            found && (found[status] ?? 0),
            chosen.statuses,
            (statuses) => choose({ statuses }),
          ),
        )}
        <DropdownMenuSeparator />
        {BUILT_IN.map(({ tag, label, icon }) =>
          item(tag, label, icon, counts && (counts.get(tag) ?? 0), chosen.tags, (tags) =>
            choose({ tags }),
          ),
        )}
        {written.length > 0 && <DropdownMenuSeparator />}
        {written.map((tag) =>
          item(tag, tag, undefined, counts && (counts.get(tag) ?? 0), chosen.tags, (tags) =>
            choose({ tags }),
          ),
        )}
        {active && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => choose({ tags: [], statuses: [] })}>
              Show everything
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          render={
            <a
              href="https://storybook.js.org/docs/writing-stories/tags"
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          <DocumentIcon />
          Learn how to add tags
          <ShareAltIcon className="ml-auto" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
