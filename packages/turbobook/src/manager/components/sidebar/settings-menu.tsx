import { CogIcon, CommandIcon, DocumentIcon, InfoIcon, ShareAltIcon } from '@storybook/icons';
import { Link } from '@tanstack/react-router';

import { keyCaps, run, shortcuts, type ShortcutId } from '../../shortcuts.ts';
import type { To } from '../sidebar.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu.tsx';

export const Keys = ({ id }: { id: ShortcutId }) => (
  <kbd className="turbobook-keys">{keyCaps(id)}</kbd>
);

const COMMANDS: ShortcutId[] = [
  'prevComponent',
  'nextComponent',
  'prevStory',
  'nextStory',
  'collapseAll',
  'expandAll',
];

type Props = {
  /** Where a settings page is, given its last path segment. */
  settings: (page: string) => To;
  /** What a settings page goes back to when it is closed. */
  from?: string;
};

/** The menu behind the gear: the settings pages, and the sidebar's commands with their shortcuts. */
export function SettingsMenu({ settings, from }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="turbobook-icon-button ml-auto" aria-label="Settings">
        <CogIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto" align="start">
        <DropdownMenuItem render={<Link {...settings('about')} state={{ from }} />}>
          <InfoIcon />
          About your Turbobook
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link {...settings('shortcuts')} state={{ from }} />}>
          <CommandIcon />
          Keyboard shortcuts
          <DropdownMenuShortcut>
            <Keys id="shortcutsPage" />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {COMMANDS.map((id) => (
          <DropdownMenuItem key={id} inset onClick={() => run(id)}>
            {shortcuts[id].label}
            <DropdownMenuShortcut>
              <Keys id={id} />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          render={<a href="https://storybook.js.org/docs" target="_blank" rel="noreferrer" />}
        >
          <DocumentIcon />
          Documentation
          <ShareAltIcon className="ml-auto" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
