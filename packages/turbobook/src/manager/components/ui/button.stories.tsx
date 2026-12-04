import { PlusIcon } from '@storybook/icons';
import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { Button } from './button.tsx';

const VARIANTS = ['default', 'outline', 'secondary', 'ghost', 'destructive', 'link'] as const;
const SIZES = ['xs', 'sm', 'default', 'lg'] as const;
const ICON_SIZES = ['icon-xs', 'icon-sm', 'icon', 'icon-lg'] as const;

const meta = preview.meta({
  title: 'Shadcn/Button',
  tags: ['autodocs'],
  component: Button,
  args: { children: 'Button', onClick: fn() },
  argTypes: {
    variant: { control: 'select', options: VARIANTS },
    size: { control: 'select', options: [...SIZES, ...ICON_SIZES] },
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
      {VARIANTS.map((variant) => (
        <Button key={variant} {...args} variant={variant}>
          {variant}
        </Button>
      ))}
      {VARIANTS.map((variant) => (
        <Button key={variant} {...args} variant={variant} disabled>
          {variant}
        </Button>
      ))}
    </div>
  ),
});

export const Sizes = meta.story({
  render: (args) => (
    <div className="flex items-end gap-3">
      {SIZES.map((size) => (
        <Button key={size} {...args} size={size}>
          {size}
        </Button>
      ))}
      {ICON_SIZES.map((size) => (
        <Button key={size} {...args} size={size} variant="outline" aria-label={`Add (${size})`}>
          <PlusIcon />
        </Button>
      ))}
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
