import { EditorIcon } from '@storybook/icons';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { reports } from '../../../shared/contracts.ts';
import { useManager } from '../../context.tsx';
import { useOpenInEditor } from '../../editor.ts';
import { story as storyOf } from '../../read.ts';
import { useFactFields } from '../../reports.ts';
import { useLinkSearch } from '../../session.ts';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '../ui/dropdown-menu.tsx';

type Props = { storyId: string; anchor: Element | null; onClose: () => void };

/**
 * The menu of a story in the sidebar: what its last run found, one line per panel that shows it,
 * each a link to that panel. It reads what a panel's tab reads: the story's own answer, and for
 * the story that is open what its page in this tab said since. It is rendered when it is open, and
 * its answer is in the cache by then.
 */
export function StoryMenu({ storyId, anchor, onClose }: Props) {
  const { data: story } = useSuspenseQuery(storyOf(storyId));
  const { panels } = useManager();
  const linkSearch = useLinkSearch();
  const open = useOpenInEditor();
  const fact = useFactFields(storyId, story.facts);
  const failed = fact(reports.render.kind)?.status === 'error';
  const found = panels.flatMap((panel) => (panel.fact && fact(panel.fact) ? [{ ...panel, ...fact(panel.fact) }] : []));

  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuContent anchor={anchor} align="start" side="bottom" sideOffset={6} className="w-56" aria-label={`${story.name}: what its last run found`} data-testid="story-menu">
        {failed && (
          <DropdownMenuItem render={<Link to="/story/$storyId" params={{ storyId }} search={linkSearch(storyId)} />}>
            The story failed
            <span className="turbobook-fact ml-auto" data-status="error" />
          </DropdownMenuItem>
        )}
        {found.map((panel) => (
          <DropdownMenuItem key={panel.path} render={<Link to={`/story/$storyId/${panel.path}`} params={{ storyId }} search={linkSearch(storyId)} />}>
            {panel.title}
            <span className="turbobook-fact ml-auto" data-status={panel.status}>
              {panel.count ?? ''}
            </span>
          </DropdownMenuItem>
        ))}
        {!failed && found.length === 0 && <p className="text-muted-foreground px-1.5 py-1 text-[13px]">Nothing is known of a run of this story.</p>}
        {open && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => open({ file: story.importPath })}>
              <EditorIcon />
              Open in editor
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
