import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { Textarea } from './textarea.tsx';

const meta = preview.meta({
  title: 'Shadcn/Textarea',
  tags: ['autodocs'],
  component: Textarea,
  args: { 'aria-label': 'Description', placeholder: 'Edit string...', onChange: fn() },
  decorators: [(Story) => <div className="w-64">{Story()}</div>],
});

export const Empty = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    const field = canvas.getByRole('textbox', { name: 'Description' });
    await userEvent.type(field, 'One line{enter}and another');
    expect(field).toHaveValue('One line\nand another');
  },
});

/** The field is as tall as its text. */
export const WithValue = meta.story({
  args: {
    defaultValue:
      'A story captures the rendered state of a UI component.\n\nDevelopers write several stories per component, one for each state it can be in.',
  },
});
export const Disabled = meta.story({
  args: { defaultValue: 'It cannot be changed.', disabled: true },
});
export const Invalid = meta.story({
  args: { defaultValue: '{ "not": json', 'aria-invalid': true },
});
