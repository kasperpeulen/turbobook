import preview from '../../../../../.turbobook/preview.tsx';

import { Textarea as Component } from './Textarea.tsx';

const meta = preview.meta({
  title: 'Form/Textarea',
  component: Component,
});

export const Textarea = meta.story({
  render: (args) => <Component aria-label="Sample textarea" {...args} />,
});
