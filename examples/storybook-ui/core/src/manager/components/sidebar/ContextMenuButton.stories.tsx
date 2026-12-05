import preview from '../../../../../.turbobook/preview.tsx';
import React from 'react';

import { EllipsisIcon } from '@storybook/icons';

import { ContextMenuButton } from './ContextMenuButton.tsx';

/**
 * The ⋯ trigger for a sidebar row's context menu. A ghost Button that tints on hover, and takes
 * the selection accent inside a selected row (`[data-selected="true"]`) so it stays visible on the
 * selection color.
 */
const meta = preview.meta({
  title: 'Sidebar/ContextMenuButton',
  component: ContextMenuButton,
  globals: { sb_theme: 'side-by-side' },
  args: {
    ariaLabel: 'Open context menu',
    children: <EllipsisIcon />,
  },
  decorators: [
    (StoryFn) => (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 16 }}>
        <StoryFn />
      </div>
    ),
  ],
});

export const Default = meta.story();

export const Hover = meta.story({
  parameters: { pseudo: { hover: true } },
});

export const FocusVisible = meta.story({
  parameters: { pseudo: { focusVisible: true } },
});

export const OnSelectedRow = meta.story({
  decorators: [
    (StoryFn) => (
      <div data-selected="true" style={{ display: 'flex', padding: 4 }}>
        <StoryFn />
      </div>
    ),
  ],
});

export const OnSelectedRowHover = meta.story({
  ...OnSelectedRow.input,
  parameters: { pseudo: { hover: true } },
});
