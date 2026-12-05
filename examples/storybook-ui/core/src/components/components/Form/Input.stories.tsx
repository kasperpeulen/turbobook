import preview from '../../../../../.turbobook/preview.tsx';

import { Input as Component } from './Input.tsx';

const meta = preview.meta({
  title: 'Form/Input',
  component: Component,
});

export const Input = meta.story({
  render: (args) => <Component aria-label="Sample input" {...args} />,
});

export const WithSuffix = meta.story({
  render: (args) => <Component aria-label="Sample input" suffix="px" value="10" {...args} />,
});
