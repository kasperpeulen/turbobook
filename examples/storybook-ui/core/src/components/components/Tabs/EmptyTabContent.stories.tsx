import preview from '../../../../../.turbobook/preview.tsx';
import React from 'react';

import { Link } from 'storybook/internal/components';

import { DocumentIcon } from '@storybook/icons';

import { EmptyTabContent } from './EmptyTabContent.tsx';

const meta = preview.meta({
  title: 'Tabs/TabContentEmpty',
  component: EmptyTabContent,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
});

export const OnlyTitle = meta.story({
  args: {
    title: 'Nothing found',
  },
});

export const TitleAndDescription = meta.story({
  args: {
    title: 'Nothing found',
    description: 'Sorry, there is nothing to display here.',
  },
});

export const TitleAndFooter = meta.story({
  args: {
    title: 'Nothing found',
    footer: (
      <Link href="foo" withArrow>
        <DocumentIcon /> See the docs
      </Link>
    ),
  },
});

export const TitleDescriptionAndFooter = meta.story({
  args: {
    title: 'Nothing found',
    description: 'Sorry, there is nothing to display here.',
    footer: (
      <Link href="foo" withArrow>
        <DocumentIcon /> See the docs
      </Link>
    ),
  },
});
