import { useState } from 'react';

import preview from '../../../../.turbobook/preview.tsx';
import { Slider } from './slider.tsx';

const meta = preview.meta({
  title: 'Shadcn/Slider',
  tags: ['autodocs'],
  component: Slider,
  decorators: [(Story) => <div className="w-64 py-2">{Story()}</div>],
});

export const Default = meta.story(() => <Slider aria-label="Opacity" defaultValue={[40]} />);

/** Two values are a range, with a thumb at each end. */
export const Range = meta.story(() => <Slider aria-label="Price" defaultValue={[20, 70]} />);
export const Steps = meta.story(() => (
  <Slider aria-label="Opacity" defaultValue={[50]} step={25} />
));
export const Disabled = meta.story(() => (
  <Slider aria-label="Opacity" defaultValue={[40]} disabled />
));
export const Vertical = meta.story({
  render: () => <Slider aria-label="Opacity" defaultValue={[40]} orientation="vertical" />,
  decorators: [(Story) => <div className="h-40">{Story()}</div>],
});

/** The value is the caller's: it is held in state, and the slider says when it changes. */
export const Controlled = meta.story(() => {
  // One thumb gives a number and two give a list: the slider's value is either.
  const [opacity, setOpacity] = useState<number | readonly number[]>(40);
  return (
    <>
      <Slider aria-label="Opacity" value={opacity} onValueChange={setOpacity} />
      <p className="text-muted-foreground mt-2 text-[13px]">Opacity: {opacity}%</p>
    </>
  );
});
