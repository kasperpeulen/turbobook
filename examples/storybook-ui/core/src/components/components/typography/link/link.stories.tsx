import preview from '../../../../../../.turbobook/preview.tsx';
import type { ComponentProps } from 'react';
import React from 'react';

import { DiscordIcon, SidebarIcon } from '@storybook/icons';

import { action } from 'storybook/actions';
import { expect, fn } from 'storybook/test';

import { Link } from './link.tsx';

const onClick = action('onClick');

const meta = preview.meta({
  component: Link,
});

export const CancelWOnClick = meta.story({
  args: {
    href: '/',
    onClick,
    children: 'Try clicking with different mouse buttons and modifier keys (shift/ctrl/alt/cmd)',
  },
  name: 'Cancel w/ onClick',
});

export const CancelWHref = meta.story({
  args: {
    href: 'http://example.com',
    children: 'Link',
  },
  name: 'Cancel w/ href',
});

export const NoCancelWOnClick = meta.story({
  args: {
    href: '/',
    children: 'Any click will go through',
    onClick,
  },
  name: 'No-cancel w/ onClick',
});

export const NoCancelWHref = meta.story({
  args: {
    href: 'http://example.com',
    children: 'Link',
  },
  name: 'No-cancel w/ href',
});

export const ButtonLink = meta.story({
  args: {
    children: 'Click me',
    onClick: fn(),
  },
  name: 'Link-styled button',
  play: async ({ args, canvas }) => {
    const link = canvas.getByRole('button', { name: 'Click me' });
    link.focus();
    expect(link).toHaveFocus();
    link.click();
    expect(args.onClick).toHaveBeenCalled();
  },
});

export const StyledLinks = meta.story({
  render: (args: ComponentProps<typeof Link>) => (
    <div>
      <Link href="http://google.com" {...args}>
        Default
      </Link>
      <br />
      <Link secondary href="http://google.com" {...args}>
        Secondary
      </Link>
      <br />
      <Link tertiary href="http://google.com" {...args}>
        tertiary
      </Link>
      <br />
      <Link nochrome href="http://google.com" {...args}>
        nochrome
      </Link>
      <br />
      <Link href="http://google.com" {...args}>
        <DiscordIcon />
        With icon in front
      </Link>
      <br />
      <Link title="Toggle sidebar" containsIcon href="http://google.com" {...args}>
        {/* A linked icon by itself   */}
        <SidebarIcon />
      </Link>
      <br />
      <Link containsIcon withArrow href="http://google.com" {...args}>
        With arrow behind
      </Link>
      <br />
      <span
        style={{
          background: '#333',
        }}
      >
        <Link inverse href="http://google.com" {...args}>
          Inverted colors
        </Link>
      </span>
      <br />
    </div>
  ),
  name: 'Styled links',
});
