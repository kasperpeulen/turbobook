import { PlusIcon } from '@storybook/icons';
import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { Button } from './button.tsx';

const meta = preview.meta({
  title: 'Shadcn/Button',
  tags: ['autodocs'],
  component: Button,
  args: { children: 'Button', onClick: fn() },
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'outline', 'secondary', 'ghost', 'destructive', 'link'],
    },
    size: {
      control: 'select',
      options: ['xs', 'sm', 'default', 'lg', 'icon-xs', 'icon-sm', 'icon', 'icon-lg'],
    },
  },
});

export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Button' }));
    expect(args.onClick).toHaveBeenCalledOnce();
  },
});

/** Every variant, at rest and disabled. */
export const Variants = meta.story({
  render: (args) => (
    <div className="grid w-fit grid-cols-[repeat(6,auto)] items-center gap-3">
      <Button {...args} variant="default">
        default
      </Button>
      <Button {...args} variant="outline">
        outline
      </Button>
      <Button {...args} variant="secondary">
        secondary
      </Button>
      <Button {...args} variant="ghost">
        ghost
      </Button>
      <Button {...args} variant="destructive">
        destructive
      </Button>
      <Button {...args} variant="link">
        link
      </Button>
      <Button {...args} variant="default" disabled>
        default
      </Button>
      <Button {...args} variant="outline" disabled>
        outline
      </Button>
      <Button {...args} variant="secondary" disabled>
        secondary
      </Button>
      <Button {...args} variant="ghost" disabled>
        ghost
      </Button>
      <Button {...args} variant="destructive" disabled>
        destructive
      </Button>
      <Button {...args} variant="link" disabled>
        link
      </Button>
    </div>
  ),
});

export const Sizes = meta.story({
  render: (args) => (
    <div className="flex items-end gap-3">
      <Button {...args} size="xs">
        xs
      </Button>
      <Button {...args} size="sm">
        sm
      </Button>
      <Button {...args} size="default">
        default
      </Button>
      <Button {...args} size="lg">
        lg
      </Button>
      <Button {...args} size="icon-xs" variant="outline" aria-label="Add (icon-xs)">
        <PlusIcon />
      </Button>
      <Button {...args} size="icon-sm" variant="outline" aria-label="Add (icon-sm)">
        <PlusIcon />
      </Button>
      <Button {...args} size="icon" variant="outline" aria-label="Add (icon)">
        <PlusIcon />
      </Button>
      <Button {...args} size="icon-lg" variant="outline" aria-label="Add (icon-lg)">
        <PlusIcon />
      </Button>
    </div>
  ),
});

export const WithIcon = meta.story({
  args: {
    variant: 'outline',
    children: (
      <>
        <PlusIcon data-icon="inline-start" />
        Add story
      </>
    ),
  },
});

export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ args, canvas, userEvent, expect }) => {
    const button = canvas.getByRole('button', { name: 'Button' });
    expect(button).toBeDisabled();
    // A disabled button takes no pointer events. This presses it all the same.
    await userEvent.setup({ pointerEventsCheck: 0 }).click(button);
    expect(args.onClick).not.toHaveBeenCalled();
  },
});

/**
 * The button on another element. It is a button to a screen reader all the same: a link that should
 * read as a link takes the button's look and not the button (see Shell/Tool).
 */
export const AsLink = meta.story({
  args: {
    variant: 'outline',
    nativeButton: false,
    render: <a href="https://storybook.js.org/docs" />,
    children: 'Documentation',
    onClick: undefined,
  },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('button', { name: 'Documentation' })).toHaveAttribute(
      'href',
      'https://storybook.js.org/docs',
    );
  },
});
