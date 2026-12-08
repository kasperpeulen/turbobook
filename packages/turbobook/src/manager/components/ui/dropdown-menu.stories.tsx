import { CogIcon, InfoIcon, TrashIcon } from '@storybook/icons';

// `@turbobook/react`, which the core's own stories reach as its preview file does.
import { Many, OneOf, Optional } from '../../../../../react/src/index.tsx';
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

const meta = preview.meta({
  title: 'Shadcn/Dropdown Menu',
  tags: ['autodocs'],
  component: DropdownMenu,
  // A trigger and what it opens: any number of items of any kind, in any order. A submenu is
  // written out one level deep.
  subcomponents: (
    <DropdownMenu>
      <DropdownMenuTrigger>Open</DropdownMenuTrigger>
      <DropdownMenuContent>
        <Many>
          <OneOf>
            <DropdownMenuItem>Item</DropdownMenuItem>
            <DropdownMenuCheckboxItem>Checkbox item</DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <Optional>
                <DropdownMenuLabel>Label</DropdownMenuLabel>
              </Optional>
              <Many>
                <DropdownMenuItem>Item</DropdownMenuItem>
              </Many>
            </DropdownMenuGroup>
            <DropdownMenuRadioGroup>
              <Many>
                <DropdownMenuRadioItem value="item">Radio item</DropdownMenuRadioItem>
              </Many>
            </DropdownMenuRadioGroup>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Submenu</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <Many>
                  <DropdownMenuItem>Item</DropdownMenuItem>
                </Many>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </OneOf>
        </Many>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  // The menu is drawn on the page, under its trigger: the story leaves it room.
  decorators: [(Story) => <div className="min-h-64">{Story()}</div>],
});

/** Closed until its trigger is pressed. Choosing an item closes it again. */
export const Closed = meta.story(() => (
  <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="outline" />}>Settings</DropdownMenuTrigger>
    <DropdownMenuContent className="w-60">
      <DropdownMenuItem>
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
  </DropdownMenu>
));

export const Open = meta.story({
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Settings</DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <DropdownMenuItem>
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
    </DropdownMenu>
  ),
  // The story shows the menu open, and its code is the menu as it is written: a play function presses the trigger.
  play: async ({ canvas, userEvent }) => userEvent.click(canvas.getByRole('button')),
});

/** Items that are on or off. The menu stays open while they are chosen. */
export const WithCheckboxItems = meta.story({
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Tags</DropdownMenuTrigger>
      <DropdownMenuContent className="w-48">
        <DropdownMenuCheckboxItem>autodocs</DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem defaultChecked>play-fn</DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem>experimental</DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvas, userEvent }) => userEvent.click(canvas.getByRole('button')),
});

/** One of a set, as a menu in the toolbar is. */
export const WithRadioItems = meta.story({
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Theme</DropdownMenuTrigger>
      <DropdownMenuContent className="w-40">
        <DropdownMenuRadioGroup defaultValue="light">
          <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvas, userEvent }) => userEvent.click(canvas.getByRole('button')),
});

export const WithLabelsAndASubmenu = meta.story({
  render: () => (
    <DropdownMenu>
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
    </DropdownMenu>
  ),
  play: async ({ canvas, userEvent }) => userEvent.click(canvas.getByRole('button')),
});
