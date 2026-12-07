import { useState } from 'react';

import preview from '../../../../.turbobook/preview.tsx';
import { Checkbox } from './checkbox.tsx';

const meta = preview.meta({
  title: 'Shadcn/Checkbox',
  tags: ['autodocs'],
  component: Checkbox,
});

/** With a label, as the Controls panel shows a list of options. */
export const WithLabel = meta.story(() => (
  <label className="flex w-fit items-center gap-2 text-[13px]">
    <Checkbox />
    Show the grid
  </label>
));

export const Unchecked = meta.story(() => <Checkbox aria-label="Accept" />);
export const Checked = meta.story(() => <Checkbox aria-label="Accept" defaultChecked />);
export const Disabled = meta.story(() => <Checkbox aria-label="Accept" disabled />);
export const CheckedAndDisabled = meta.story(() => (
  <Checkbox aria-label="Accept" defaultChecked disabled />
));
export const Invalid = meta.story(() => <Checkbox aria-label="Accept" aria-invalid />);

/** Whether it is checked is the caller's: it is held in state, and the checkbox says when it changes. */
export const Controlled = meta.story(() => {
  const [grid, setGrid] = useState(false);
  return (
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <Checkbox checked={grid} onCheckedChange={setGrid} />
      {grid ? 'The grid is shown' : 'Show the grid'}
    </label>
  );
});
