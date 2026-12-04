import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { Input } from './input.tsx';

const meta = preview.meta({
  title: 'Shadcn/Input',
  tags: ['autodocs'],
  component: Input,
  args: { 'aria-label': 'Name', placeholder: 'Edit string...', onChange: fn() },
  decorators: [(Story) => <div className="w-64">{Story()}</div>],
});

export const Empty = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const input = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.type(input, 'Ada');
    expect(input).toHaveValue('Ada');
    expect(args.onChange).toHaveBeenCalledTimes(3);
  },
});

export const WithValue = meta.story({ args: { defaultValue: 'Ada Lovelace' } });
export const Disabled = meta.story({ args: { defaultValue: 'Ada Lovelace', disabled: true } });
export const Invalid = meta.story({
  args: { defaultValue: 'ada at example', 'aria-invalid': true },
});
export const Number = meta.story({
  args: {
    type: 'number',
    'aria-label': 'Count',
    placeholder: 'Edit number...',
    defaultValue: 42,
    min: 0,
    max: 100,
  },
});
export const File = meta.story({
  args: { type: 'file', 'aria-label': 'Avatar', placeholder: undefined },
});
