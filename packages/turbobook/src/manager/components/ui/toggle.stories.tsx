import { GridIcon } from '@storybook/icons';
import { useState } from 'react';

import preview from '../../../../.turbobook/preview.tsx';
import { Toggle } from './toggle.tsx';

const meta = preview.meta({
  title: 'Shadcn/Toggle',
  tags: ['autodocs'],
  component: Toggle,
  argTypes: {
    variant: { control: 'inline-radio', options: ['default', 'outline'] },
    size: { control: 'inline-radio', options: ['sm', 'default', 'lg'] },
  },
});

export const Default = meta.story(() => <Toggle>Bold</Toggle>);
export const Pressed = meta.story(() => <Toggle defaultPressed>Bold</Toggle>);
export const Outline = meta.story(() => <Toggle variant="outline">Bold</Toggle>);
export const Disabled = meta.story(() => <Toggle disabled>Bold</Toggle>);
export const WithIcon = meta.story(() => (
  <Toggle aria-label="Show the grid">
    <GridIcon />
  </Toggle>
));

export const Sizes = meta.story(() => (
  <div className="flex items-end gap-3">
    <Toggle variant="outline" size="sm">
      sm
    </Toggle>
    <Toggle variant="outline" size="default">
      default
    </Toggle>
    <Toggle variant="outline" size="lg">
      lg
    </Toggle>
  </div>
));

/** Whether it is pressed is the caller's: it is held in state, and the toggle says when it changes. */
export const Controlled = meta.story(() => {
  const [bold, setBold] = useState(false);
  return (
    <>
      <Toggle pressed={bold} onPressedChange={setBold}>
        Bold
      </Toggle>
      <p className={bold ? 'mt-2 text-[13px] font-bold' : 'mt-2 text-[13px]'}>
        The quick brown fox
      </p>
    </>
  );
});
