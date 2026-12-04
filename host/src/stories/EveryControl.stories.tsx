import preview from '../../.turbobook/preview';

import { EveryControl } from './EveryControl';

const sizes = ['small', 'medium', 'large'];

// One arg for every type of control Storybook has.
const meta = preview.meta({
  title: 'Fixture/Every control',
  component: EveryControl,
  tags: ['autodocs'],
  argTypes: {
    boolean: { control: 'boolean' },
    number: { control: 'number' },
    range: { control: { type: 'range', min: 0, max: 100, step: 5 } },
    text: { control: 'text' },
    color: { control: 'color' },
    date: { control: 'date' },
    object: { control: 'object' },
    file: { control: { type: 'file', accept: '.png' } },
    radio: { control: 'radio', options: sizes },
    inlineRadio: { control: 'inline-radio', options: sizes },
    check: { control: 'check', options: sizes },
    inlineCheck: { control: 'inline-check', options: sizes },
    select: { control: 'select', options: sizes },
    multiSelect: { control: 'multi-select', options: sizes },
  },
});

export const Filled = meta.story({
  args: {
    boolean: true,
    number: 42,
    range: 35,
    text: 'Hello',
    color: '#1ea7fd',
    date: 1767225600000,
    object: { name: 'Jane', tags: ['a', 'b'] },
    file: [],
    radio: 'medium',
    inlineRadio: 'medium',
    check: ['small', 'large'],
    inlineCheck: ['small', 'large'],
    select: 'medium',
    multiSelect: ['small', 'large'],
  },
});

/** No arg has a value: every control shows its empty state. */
export const Unset = meta.story();
