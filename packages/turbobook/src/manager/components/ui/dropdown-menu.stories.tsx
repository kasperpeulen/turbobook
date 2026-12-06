import { CogIcon, InfoIcon, TrashIcon } from '@storybook/icons';
import { useState } from 'react';
import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { Button } from './button.tsx';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './dropdown-menu.tsx';

const onAbout = fn().mockName('onAbout');

const meta = preview.meta({
  title: 'Shadcn/Dropdown Menu',
  tags: ['autodocs'],
  component: DropdownMenu,
  // The menu is drawn on the page, under its trigger: the story leaves it room.
  decorators: [(Story) => <div className="min-h-64">{Story()}</div>],
  args: {
    children: (
      <>
        <DropdownMenuTrigger render={<Button variant="outline" />}>Settings</DropdownMenuTrigger>
        <DropdownMenuContent className="w-60">
          <DropdownMenuItem onClick={onAbout}>
            <InfoIcon />
            About your Turbobook
          </DropdownMenuItem>
          <DropdownMenuItem>
            <CogIcon />
            Keyboard shortcuts
            <DropdownMenuShortcut>⌘ ⇧ ,</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled>Check for updates</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">
            <TrashIcon />
            Clear what was remembered
          </DropdownMenuItem>
        </DropdownMenuContent>
      </>
    ),
  },
});

/** Closed until its trigger is pressed. Choosing an item closes it again. */
export const Closed = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Settings' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'About your Turbobook' }));
    expect(onAbout).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  },
});

export const Open = meta.story({ args: { defaultOpen: true } });

/** Enter opens the menu from its trigger, the arrow keys walk the items, and Escape closes it. */
export const WithTheKeyboard = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor }) => {
    canvas.getByRole('button', { name: 'Settings' }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'About your Turbobook' })).toHaveFocus(),
    );
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /Keyboard shortcuts/ })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(canvas.getByRole('button', { name: 'Settings' })).toHaveFocus();
  },
});

function Tags() {
  const [chosen, setChosen] = useState(['play-fn']);
  return (
    <>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Tags</DropdownMenuTrigger>
      <DropdownMenuContent className="w-48">
        <DropdownMenuCheckboxItem
          checked={chosen.includes('autodocs')}
          onCheckedChange={(checked) =>
            setChosen(
              checked ? [...chosen, 'autodocs'] : chosen.filter((tag) => tag !== 'autodocs'),
            )
          }
        >
          autodocs
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={chosen.includes('play-fn')}
          onCheckedChange={(checked) =>
            setChosen(checked ? [...chosen, 'play-fn'] : chosen.filter((tag) => tag !== 'play-fn'))
          }
        >
          play-fn
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={chosen.includes('experimental')}
          onCheckedChange={(checked) =>
            setChosen(
              checked
                ? [...chosen, 'experimental']
                : chosen.filter((tag) => tag !== 'experimental'),
            )
          }
        >
          experimental
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </>
  );
}

/** Items that are on or off. The menu stays open while they are chosen. */
export const WithCheckboxItems = meta.story({
  args: { defaultOpen: true, children: <Tags /> },
  play: async ({ screen, userEvent, expect }) => {
    const item = await screen.findByRole('menuitemcheckbox', { name: 'autodocs' });
    expect(item).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(item);
    expect(item).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemcheckbox', { name: 'play-fn' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  },
});

/** One of a set, as a menu in the toolbar is. */
export const WithRadioItems = meta.story({
  args: {
    defaultOpen: true,
    children: (
      <>
        <DropdownMenuTrigger render={<Button variant="outline" />}>Theme</DropdownMenuTrigger>
        <DropdownMenuContent className="w-40">
          <DropdownMenuRadioGroup defaultValue="light">
            <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </>
    ),
  },
  play: async ({ screen, userEvent, expect }) => {
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Dark' }));
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Light' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  },
});

export const WithLabelsAndASubmenu = meta.story({
  args: {
    defaultOpen: true,
    children: (
      <>
        <DropdownMenuTrigger render={<Button variant="outline" />}>Story</DropdownMenuTrigger>
        <DropdownMenuContent className="w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Sidebar</DropdownMenuLabel>
            <DropdownMenuItem inset>Collapse all</DropdownMenuItem>
            <DropdownMenuItem inset>Expand all</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Open in</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>A new tab</DropdownMenuItem>
              <DropdownMenuItem>The editor</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </>
    ),
  },
});
