import { DocumentIcon, FilterIcon, PlayHollowIcon, ShareAltIcon } from '@storybook/icons';
import { useMemo, type ReactNode } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';

import { countTags, DOCS_TAG, readTags, type Row } from '../../../shared/tree.ts';
import type { Search } from '../../session.ts';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu.tsx';

/** The two kinds of page Turbobook itself knows. Every other tag is one somebody wrote on a story. */
const BUILT_IN: [tag: string, label: string, icon: ReactNode][] = [
  [DOCS_TAG, 'Documentation', <DocumentIcon className="text-docs" />],
  ['play-fn', 'Play', <PlayHollowIcon className="text-story" />],
];

/**
 * The tag filter. What is chosen lives in the URL (`?tags=`), so the server renders the filtered
 * tree and a link to a page carries its filter along.
 */
export function TagFilter({ rows }: { rows: Row[] }) {
  const chosen = readTags(useSearch({ strict: false }));
  const navigate = useNavigate();
  const counts = useMemo(() => countTags(rows), [rows]);
  const written = [...counts.keys()].filter((tag) => !BUILT_IN.some(([builtIn]) => builtIn === tag)).sort();

  const choose = (tags: string[]) => navigate({ to: '.', search: (previous: Search) => ({ ...previous, tags: tags.join(',') || undefined }), replace: true, resetScroll: false });
  const item = (tag: string, label: string, icon?: ReactNode) => (
    <DropdownMenuCheckboxItem key={tag} checked={chosen.includes(tag)} onCheckedChange={(checked) => choose(checked ? [...chosen, tag] : chosen.filter((other) => other !== tag))}>
      <span className="flex size-3.5 items-center justify-center">{icon}</span>
      <span className="truncate">{label}</span>
      <span className="text-muted-foreground ml-auto pl-3 tabular-nums">{counts.get(tag) ?? 0}</span>
    </DropdownMenuCheckboxItem>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="turbobook-icon-button" aria-label="Tag filters" data-active={chosen.length > 0 || undefined}>
        <FilterIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60" align="start" alignOffset={-120} sideOffset={8}>
        {BUILT_IN.map(([tag, label, icon]) => item(tag, label, icon))}
        {written.length > 0 && <DropdownMenuSeparator />}
        {written.map((tag) => item(tag, tag))}
        {chosen.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => choose([])}>Show everything</DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<a href="https://storybook.js.org/docs/writing-stories/tags" target="_blank" rel="noreferrer" />}>
          <DocumentIcon />
          Learn how to add tags
          <ShareAltIcon className="ml-auto" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
