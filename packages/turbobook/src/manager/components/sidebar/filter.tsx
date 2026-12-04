import {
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
  countStatuses,
  countTags,
  DOCS_TAG,
  LOUD,
  readFilter,
  type Filter as Chosen,
  type Row,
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
 * What is chosen lives in the URL (`?status=` and `?tags=`), so the server renders the filtered
 * tree and a link to a page carries its filter along. It counts in every row and every status,
 * which the browser fetches: until a list is there, what is counted in it has no number yet.
 */
export function Filter({ rows, statuses }: { rows?: Row[]; statuses?: Statuses }) {
  const chosen = readFilter(useSearch({ strict: false }));
  const navigate = useNavigate();
  const counts = rows && countTags(rows);
  const found = rows && statuses && countStatuses(rows, statuses);
  // The tags somebody wrote: those on a page, and those the URL asks for.
  const written = [...new Set([...(counts?.keys() ?? []), ...chosen.tags])]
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
  const toggled = <T,>(list: T[], item: T, checked: boolean) =>
    checked ? [...list, item] : list.filter((other) => other !== item);
  const item = (
    key: string,
    label: string,
    icon: ReactNode,
    count: number | undefined,
    checked: boolean,
    onCheckedChange: (checked: boolean) => void,
  ) => (
    <DropdownMenuCheckboxItem key={key} checked={checked} onCheckedChange={onCheckedChange}>
      <span className="flex size-3.5 items-center justify-center">{icon}</span>
      <span className="truncate">{label}</span>
      <span className="text-muted-foreground ml-auto pl-3 tabular-nums">{count}</span>
    </DropdownMenuCheckboxItem>
  );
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
            chosen.statuses.includes(status),
            (checked) => choose({ statuses: toggled(chosen.statuses, status, checked) }),
          ),
        )}
        <DropdownMenuSeparator />
        {BUILT_IN.map(({ tag, label, icon }) =>
          item(
            tag,
            label,
            icon,
            counts && (counts.get(tag) ?? 0),
            chosen.tags.includes(tag),
            (checked) => choose({ tags: toggled(chosen.tags, tag, checked) }),
          ),
        )}
        {written.length > 0 && <DropdownMenuSeparator />}
        {written.map((tag) =>
          item(
            tag,
            tag,
            undefined,
            counts && (counts.get(tag) ?? 0),
            chosen.tags.includes(tag),
            (checked) => choose({ tags: toggled(chosen.tags, tag, checked) }),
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
