import { PlusIcon } from '@storybook/icons';

import preview from '../../../../.turbobook/preview.tsx';
import { Button } from './button.tsx';

const meta = preview.meta({
  title: 'Shadcn/Button',
  tags: ['autodocs'],
  component: Button,
});

export const Default = meta.story(() => <Button>Button</Button>);

/** Every variant, at rest and disabled. */
export const Variants = meta.story(() => (
  <div className="grid w-fit grid-cols-[repeat(6,auto)] items-center gap-3">
    <Button variant="default">default</Button>
    <Button variant="outline">outline</Button>
    <Button variant="secondary">secondary</Button>
    <Button variant="ghost">ghost</Button>
    <Button variant="destructive">destructive</Button>
    <Button variant="link">link</Button>
    <Button variant="default" disabled>
      default
    </Button>
    <Button variant="outline" disabled>
      outline
    </Button>
    <Button variant="secondary" disabled>
      secondary
    </Button>
    <Button variant="ghost" disabled>
      ghost
    </Button>
    <Button variant="destructive" disabled>
      destructive
    </Button>
    <Button variant="link" disabled>
      link
    </Button>
  </div>
));

export const Sizes = meta.story(() => (
  <div className="flex items-end gap-3">
    <Button size="xs">xs</Button>
    <Button size="sm">sm</Button>
    <Button size="default">default</Button>
    <Button size="lg">lg</Button>
    <Button size="icon-xs" variant="outline" aria-label="Add (icon-xs)">
      <PlusIcon />
    </Button>
    <Button size="icon-sm" variant="outline" aria-label="Add (icon-sm)">
      <PlusIcon />
    </Button>
    <Button size="icon" variant="outline" aria-label="Add (icon)">
      <PlusIcon />
    </Button>
    <Button size="icon-lg" variant="outline" aria-label="Add (icon-lg)">
      <PlusIcon />
    </Button>
  </div>
));

export const WithIcon = meta.story(() => (
  <Button variant="outline">
    <PlusIcon data-icon="inline-start" />
    Add story
  </Button>
));

export const Disabled = meta.story(() => <Button disabled>Button</Button>);

/**
 * The button on another element. It is a button to a screen reader all the same: a link that should
 * read as a link takes the button's look and not the button (see Shell/Tool).
 */
export const AsLink = meta.story(() => (
  <Button
    variant="outline"
    nativeButton={false}
    render={<a href="https://storybook.js.org/docs" />}
  >
    Documentation
  </Button>
));
