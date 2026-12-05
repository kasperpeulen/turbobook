import preview from '../../../../../../.turbobook/preview.tsx';
import React, { useEffect } from 'react';

import { ManagerContext } from 'storybook/manager-api';
import { expect, waitFor, within } from 'storybook/test';

import { LayoutProvider, useLayout } from '../../layout/LayoutProvider.tsx';
import { MobileAbout } from './MobileAbout.tsx';

/** A helper component to open the about page via the MobileLayoutContext */
const OpenAboutHelper = ({ children }: { children: any }) => {
  const { setMobileAboutOpen } = useLayout();
  useEffect(() => {
    setMobileAboutOpen(true);
  }, [setMobileAboutOpen]);
  return children;
};

const meta = preview.meta({
  component: MobileAbout,
  title: 'Mobile/About',
  globals: { sb_theme: 'light', viewport: { value: 'mobile1' } },
  parameters: {
    layout: 'fullscreen',
    chromatic: { viewports: [320] },
  },
  decorators: [
    (storyFn) => {
      return (
        <ManagerContext.Provider
          value={
            {
              api: {
                getCurrentVersion: () => ({
                  version: '7.2.0',
                }),
              },
            } as any
          }
        >
          <LayoutProvider>
            <OpenAboutHelper>{storyFn()}</OpenAboutHelper>
          </LayoutProvider>
        </ManagerContext.Provider>
      );
    },
  ],
});

export const Default = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('link', { name: 'GitHub' })).toBeVisible());
    await expect(canvas.getByRole('link', { name: 'Documentation' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Chromatic' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Storybook Community' })).toBeVisible();
  },
});
export const Dark = meta.story({
  globals: { sb_theme: 'dark' },
});

export const Closed = meta.story({
  play: async ({ canvasElement }) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const closeButton = within(canvasElement).getByText('Back');
    closeButton.click();
  },
});
