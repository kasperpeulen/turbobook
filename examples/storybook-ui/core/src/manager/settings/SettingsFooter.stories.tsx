import preview from '../../../../.turbobook/preview.tsx';
import React from 'react';

import type { Decorator } from '@storybook/react-vite';

import SettingsFooter from './SettingsFooter.tsx';

const meta = preview.meta({
  component: SettingsFooter,
  title: 'Settings/SettingsFooter',
  decorators: [
    ((StoryFn, c) => (
      <div style={{ width: '600px', margin: '2rem auto' }}>
        <StoryFn {...c} />
      </div>
    )) as Decorator,
  ],
});

export const Basic = meta.story(() => <SettingsFooter />);
