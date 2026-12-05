import preview from '../../../../../.turbobook/preview.tsx';
import React from 'react';

import { StopAltIcon } from '@storybook/icons';

import type { StoryObj } from '@storybook/react-vite';

import { ProgressSpinner } from './ProgressSpinner.tsx';

const meta = preview.meta({
  component: ProgressSpinner,
});
type Story = StoryObj<typeof meta>;

export const Forty = meta.story({
  args: {
    percentage: 40,
  },
});

export const Seventy = meta.story({
  args: {
    percentage: 70,
  },
});

export const Zero = meta.story({
  args: {
    percentage: 0,
  },
});

export const Small = meta.story({
  args: {
    percentage: 40,
    size: 16,
  },
});

export const Thick = meta.story({
  args: {
    percentage: 40,
    width: 3,
  },
});

export const Paused = meta.story({
  args: {
    percentage: 40,
    running: false,
  },
});

export const Colored = meta.story({
  args: Forty.input.args,
  decorators: [
    (Story) => (
      <div style={{ color: 'hotpink' }}>
        <Story />
      </div>
    ),
  ],
});

export const WithContent = meta.story({
  ...Colored.input,
  args: {
    ...Colored.input.args,
    children: <StopAltIcon size={10} />,
  },
});
