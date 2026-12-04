import { EditorIcon, PlayHollowIcon } from '@storybook/icons';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { reports } from '../../../shared/contracts.ts';
import { useManager, usePage } from '../../context.tsx';
import { useOpenInEditor } from '../../editor.ts';
import { story as storyOf } from '../../read.ts';
import { useLinkSearch } from '../../session.ts';
import { useTests } from '../../tests.ts';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '../ui/dropdown-menu.tsx';

type Props = {
  storyId: string;
  /** The mark the menu was opened from: it stands there, and its row gets the focus back. */ mark: HTMLElement;
  onClose: () => void;
};

/**
 * The menu of a story in the sidebar: what its last run found, one line per panel that shows it,
 * each a link to that panel. Like the mark it opens from, it says what the server knows of the
 * story as it is written (the `facts` of the story's answer). It is rendered when it is open, and
 * its answer is in the cache by then. Where a server stays, it also asks for a run of the story.
 */
export function StoryMenu({ storyId, mark, onClose }: Props) {
  const { data: story } = useSuspenseQuery(storyOf(storyId));
  const { panels } = useManager();
  const linkSearch = useLinkSearch();
  const open = useOpenInEditor();
  const live = Boolean(usePage().live);
  const { run } = useTests();
  const failed = story.facts[reports.render.kind]?.status === 'error';
  const found = panels.flatMap((panel) =>
    panel.fact && story.facts[panel.fact] ? [{ ...panel, ...story.facts[panel.fact] }] : [],
  );

  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuContent
        anchor={mark}
        finalFocus={() => mark.parentElement}
        align="start"
        side="bottom"
        sideOffset={6}
        className="w-56"
        aria-label={`${story.name}: what its last run found`}
        data-testid="story-menu"
      >
        {failed && (
          <DropdownMenuItem
            render={<Link to="/story/$storyId" params={{ storyId }} search={linkSearch(storyId)} />}
          >
            The story failed
            <span className="turbobook-fact ml-auto" data-status="error" />
          </DropdownMenuItem>
        )}
        {found.map((panel) => (
          <DropdownMenuItem
            key={panel.name}
            render={
              <Link
                to="/story/$storyId"
                params={{ storyId }}
                search={{ ...linkSearch(storyId), panel: panel.name }}
              />
            }
          >
            {panel.title}
            <span className="turbobook-fact ml-auto" data-status={panel.status}>
              {panel.count ?? ''}
            </span>
          </DropdownMenuItem>
        ))}
        {!failed && found.length === 0 && (
          <DropdownMenuItem disabled>Nothing is known of a run of this story.</DropdownMenuItem>
        )}
        {(live || open) && <DropdownMenuSeparator />}
        {live && (
          <DropdownMenuItem onClick={() => run([storyId])}>
            <PlayHollowIcon />
            Run tests
          </DropdownMenuItem>
        )}
        {open && (
          <DropdownMenuItem onClick={() => open({ file: story.importPath })}>
            <EditorIcon />
            Open in editor
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The menu of a component or a group, where a server stays: it asks for a run of the stories below it. */
export function BranchMenu({
  name,
  storyIds,
  mark,
  onClose,
}: {
  name: string;
  storyIds: string[];
  mark: HTMLElement;
  onClose: () => void;
}) {
  const { run } = useTests();
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuContent
        anchor={mark}
        finalFocus={() => mark.parentElement}
        align="start"
        side="bottom"
        sideOffset={6}
        className="w-56"
        aria-label={`${name}: its tests`}
        data-testid="branch-menu"
      >
        <DropdownMenuItem disabled={storyIds.length === 0} onClick={() => run(storyIds)}>
          <PlayHollowIcon />
          Run {storyIds.length} {storyIds.length === 1 ? 'test' : 'tests'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
