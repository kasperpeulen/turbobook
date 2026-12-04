import preview from '#storybook';

import { Button } from './button.tsx';

const meta = preview.meta({
  title: 'UI/Button',
  component: Button,
  args: { children: 'Button' },
});

export const Default = meta.story();
export const Outline = meta.story({ args: { variant: 'outline' } });
