import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from './native-select.tsx';

const meta = preview.meta({
  title: 'Shadcn/Native Select',
  tags: ['autodocs'],
  component: NativeSelect,
  args: {
    'aria-label': 'Size',
    defaultValue: 'medium',
    onChange: fn(),
    children: (
      <>
        <NativeSelectOption value="small">small</NativeSelectOption>
        <NativeSelectOption value="medium">medium</NativeSelectOption>
        <NativeSelectOption value="large">large</NativeSelectOption>
      </>
    ),
  },
});

export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const select = canvas.getByRole('combobox', { name: 'Size' });
    await userEvent.selectOptions(select, 'large');
    expect(select).toHaveValue('large');
    expect(args.onChange).toHaveBeenCalledOnce();
  },
});

export const Small = meta.story({ args: { size: 'sm' } });
export const Disabled = meta.story({ args: { disabled: true } });
export const Invalid = meta.story({ args: { 'aria-invalid': true } });

export const WithGroups = meta.story({
  args: {
    'aria-label': 'Viewport',
    defaultValue: 'tablet',
    children: (
      <>
        <NativeSelectOptGroup label="Mobile">
          <NativeSelectOption value="small">Small mobile</NativeSelectOption>
          <NativeSelectOption value="large">Large mobile</NativeSelectOption>
        </NativeSelectOptGroup>
        <NativeSelectOptGroup label="Larger">
          <NativeSelectOption value="tablet">Tablet</NativeSelectOption>
          <NativeSelectOption value="desktop">Desktop</NativeSelectOption>
        </NativeSelectOptGroup>
      </>
    ),
  },
});
