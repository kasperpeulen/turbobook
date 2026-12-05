import preview from '../../../../../.turbobook/preview.tsx';
import type { ComponentProps } from 'react';
import React from 'react';

import { styled } from 'storybook/theming/emotion';

import { Spaced } from './Spaced.tsx';

const PlaceholderBlock = styled.div(({ color }) => ({
  background: color || 'hotpink',
  padding: 20,
}));
const PlaceholderInline = styled.span(({ color }) => ({
  background: color || 'hotpink',
  display: 'inline-block',
  padding: 20,
}));

const meta = preview.meta({
  component: Spaced,
});

export const Default = meta.story({
  render: (args: ComponentProps<typeof Spaced>) => (
    <div>
      <PlaceholderBlock color="silver" />
      <Spaced {...args}>
        <PlaceholderBlock />
        <PlaceholderBlock />
        <PlaceholderBlock />
      </Spaced>
      <PlaceholderBlock color="silver" />
    </div>
  ),
});

export const Column = meta.story({
  render: (args: ComponentProps<typeof Spaced>) => (
    <div>
      <PlaceholderBlock color="silver" />
      <Spaced {...args}>
        <PlaceholderBlock />
        <PlaceholderBlock />
        <PlaceholderBlock />
      </Spaced>
      <PlaceholderBlock color="silver" />
    </div>
  ),
});
export const Row = meta.story({
  render: (args: ComponentProps<typeof Spaced>) => (
    <div>
      <PlaceholderInline color="silver" />
      <Spaced {...args}>
        <PlaceholderInline />
        <PlaceholderInline />
        <PlaceholderInline />
      </Spaced>
      <PlaceholderInline color="silver" />
    </div>
  ),
});
