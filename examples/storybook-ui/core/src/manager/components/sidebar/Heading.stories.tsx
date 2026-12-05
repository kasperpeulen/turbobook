import preview from '../../../../../.turbobook/preview.tsx';
import React from 'react';

import { action } from 'storybook/actions';
import { screen } from 'storybook/test';
import { type Theme, ThemeProvider, useTheme } from 'storybook/theming/emotion';

import { Heading } from './Heading.tsx';

const meta = preview.meta({
  component: Heading,
  title: 'Sidebar/Heading',
  excludeStories: /.*Data$/,
  parameters: { layout: 'fullscreen' },
  globals: { sb_theme: 'side-by-side' },
  decorators: [
    (storyFn) => <div style={{ padding: '0 20px', maxWidth: '230px' }}>{storyFn()}</div>,
  ],
});

const menuItems = [
  [
    { title: 'Menu Item 1', onClick: action('onActivateMenuItem'), id: '1' },
    { title: 'Menu Item 2', onClick: action('onActivateMenuItem'), id: '2' },
    { title: 'Menu Item 3', onClick: action('onActivateMenuItem'), id: '3' },
  ],
];

export const MenuHighlighted = meta.story(() => (
  <Heading menuHighlighted menu={menuItems} isLoading={false} />
));

export const standardData = { menu: menuItems };

export const Standard = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: undefined,
          url: undefined,
          image: undefined,
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const StandardNoLink = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: undefined,
          url: null,
          image: undefined,
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const LinkAndText = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: 'My title',
          url: 'https://example.com',
          image: null,
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const OnlyText = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: 'My title',
          url: null,
          image: null,
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const LongText = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: 'My title is way to long to actually fit',
          url: null,
          image: null,
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const CustomTitle = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: '<span style="color:red">My custom title</span>',
          url: null,
          image: null,
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const CustomBrandImage = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: 'My Title',
          url: 'https://example.com',
          image: 'https://storybook.js.org/images/placeholders/150x22.png',
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const CustomBrandImageTall = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: 'My Title',
          url: 'https://example.com',
          image: 'https://storybook.js.org/images/placeholders/100x150.png',
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const CustomBrandImageUnsizedSVG = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: 'My Title',
          url: 'https://example.com',
          image: 'https://s.cdpn.io/91525/potofgold.svg',
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const NoBrand = meta.story(() => {
  const theme = useTheme() as Theme;
  return (
    <ThemeProvider
      theme={{
        ...theme,
        brand: {
          title: undefined,
          url: null,
          image: null,
          target: undefined,
        },
      }}
    >
      <Heading menu={menuItems} isLoading={false} />
    </ThemeProvider>
  );
});

export const SkipToCanvasLinkFocused = meta.story({
  args: {
    menu: menuItems,
    skipLinkHref: '#storybook-preview-wrapper',
    isLoading: false,
  },
  globals: { sb_theme: 'light' },
  parameters: { layout: 'padded', chromatic: { delay: 300 } },
  play: () => {
    // focus each instance for chromatic/storybook's stacked theme
    screen.getAllByText('Skip to content').forEach((x) => x.focus());
  },
});
