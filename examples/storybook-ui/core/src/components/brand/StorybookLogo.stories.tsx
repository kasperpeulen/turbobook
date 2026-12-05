import preview from '../../../../.turbobook/preview.tsx';
import React from 'react';

import { StorybookLogo } from './StorybookLogo.tsx';

const meta = preview.meta({
  component: StorybookLogo,
});

export const Normal = meta.story(() => <StorybookLogo alt="Storybook logo" />);
