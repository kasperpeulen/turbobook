import preview from '../../../../../.turbobook/preview.tsx';
import React from 'react';

import { IconSymbolsDecorator } from './Filter.story-helpers.tsx';
import { TypeIconWithSymbol } from './TypeIcon.tsx';

const meta = preview.meta({
  title: 'Sidebar/TypeIcon',
  component: TypeIconWithSymbol,
  globals: { sb_theme: 'side-by-side' },
  decorators: [
    IconSymbolsDecorator,
    (StoryFn) => (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 16 }}>
        <StoryFn />
      </div>
    ),
  ],
});

export const Component = meta.story({
  args: {
    item: {
      type: 'component',
    },
  },
});

export const StoryType = meta.story({
  args: {
    item: {
      type: 'story',
      subtype: 'story',
    },
  },
});

export const Test = meta.story({
  args: {
    item: {
      type: 'story',
      subtype: 'test',
    },
  },
});

export const Docs = meta.story({
  args: {
    item: {
      type: 'docs',
    },
  },
});

export const Group = meta.story({
  args: {
    item: {
      type: 'group',
    },
  },
});
