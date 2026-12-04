import preview from '#storybook';

import { Brand, Logo } from './brand.tsx';

const meta = preview.meta({
  title: 'Manager/Brand',
  component: Brand,
});

export const Default = meta.story();
export const JustTheLogo = meta.story({ render: () => <Logo className="h-12" /> });
