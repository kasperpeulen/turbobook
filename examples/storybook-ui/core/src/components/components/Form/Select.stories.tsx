import preview from '../../../../../.turbobook/preview.tsx';
import type { StoryObj } from '@storybook/react-vite';

import { action } from 'storybook/actions';

import { Select as Component } from './Select.tsx';

const meta = preview.meta({
  title: 'Form/Select',
  component: Component,
});

type Story = StoryObj<typeof meta>;

export const Select = meta.story({
  render: (args) => (
    <Component aria-label="Fruit" onChange={action('onChange')} defaultValue="" {...args}>
      <option value="" hidden disabled>
        Select a Fruit
      </option>
      <option value="apple">Apple</option>
      <option value="banana">Banana</option>
      <option value="blueberry">Blueberry</option>
      <option value="grapes">Grapes</option>
      <option value="pineapple">Pineapple</option>
    </Component>
  ),
});

export const Rtl = meta.story({
  ...Select.input,
  decorators: [
    (Story) => (
      <div dir="rtl">
        <Story />
      </div>
    ),
  ],
});
