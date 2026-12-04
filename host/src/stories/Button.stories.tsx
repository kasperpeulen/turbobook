import preview from '../../.turbobook/preview';

import { fn } from 'turbobook/test';

import { Button } from './Button';
import { emphasis, labels } from './Button.fixtures';

const meta = preview.meta({
  title: 'Example/Button',
  component: Button,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  argTypes: {
    backgroundColor: { control: 'color' },
  },
  args: { onClick: fn() },
});

export const Primary = meta.story({
  // A picture of this story is kept next to this file, and a run from the command line compares with it.
  tags: ['screenshot'],
  args: {
    primary: true,
    label: 'Button',
  },
});

export const Secondary = meta.story({
  args: {
    label: 'Button',
  },
});

export const Large = meta.story({
  args: {
    size: 'large',
    label: 'Button',
  },
});

export const Small = meta.story({
  args: {
    size: 'small',
    label: 'Button',
  },
});

/** Args that are not written out here: a spread, an imported fixture, and options computed from it. */
export const FromFixture = meta.story({
  args: { ...emphasis, label: labels.save },
  argTypes: { label: { control: 'select', options: Object.values(labels) } },
});
