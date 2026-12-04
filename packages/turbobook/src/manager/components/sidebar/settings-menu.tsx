import { CogIcon, CommandIcon, DocumentIcon, InfoIcon, ShareAltIcon } from '@storybook/icons';
import { Link } from '@tanstack/react-router';

import { useShown, type Part } from '../../layout.ts';
import { keyCaps, run, shortcuts, type ShortcutId } from '../../shortcuts.ts';
import type { To } from '../sidebar.tsx';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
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

/** The parts of the shell the menu shows and hides, each with the shortcut that does the same. */
const PARTS: { part: Part; label: string; id: ShortcutId }[] = [
  { part: 'nav', label: 'Show sidebar', id: 'toggleNav' },
  { part: 'toolbar', label: 'Show toolbar', id: 'toolbar' },
  { part: 'panel', label: 'Show addons panel', id: 'togglePanel' },
];

/** A part of the shell, with a check in front while it is shown, as in Storybook. */
function ShowPart({ part, label, id }: (typeof PARTS)[number]) {
  const shown = useShown(part);
  return (
    <DropdownMenuCheckboxItem
      checked={shown}
      closeOnClick
      onCheckedChange={() => run(id)}
      className="data-checked:text-primary pr-1.5 pl-7 data-checked:font-bold [&>[data-slot=dropdown-menu-checkbox-item-indicator]]:right-auto [&>[data-slot=dropdown-menu-checkbox-item-indicator]]:left-2"
    >
      {label}
      <DropdownMenuShortcut>
        <Keys id={id} />
      </DropdownMenuShortcut>
    </DropdownMenuCheckboxItem>
  );
}

type Props = {
  /** Where a settings page is, given its last path segment. */
  settings: (page: string) => To;
  /** What a settings page goes back to when it is closed. */
  from?: string;
};

/** The menu behind the gear: the settings pages, the parts of the shell to show, and the sidebar's commands with their shortcuts. */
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
        {PARTS.map((part) => (
          <ShowPart key={part.part} {...part} />
        ))}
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
