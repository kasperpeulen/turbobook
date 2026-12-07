import { useState } from 'react';

import preview from '../../../../.turbobook/preview.tsx';
import { RadioGroup, RadioGroupItem } from './radio-group.tsx';

const meta = preview.meta({
  title: 'Shadcn/Radio Group',
  tags: ['autodocs'],
  component: RadioGroup,
});

export const Default = meta.story(() => (
  <RadioGroup aria-label="Size" defaultValue="medium">
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="small" />
      small
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="medium" />
      medium
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="large" />
      large
    </label>
  </RadioGroup>
));

export const NothingChosen = meta.story(() => (
  <RadioGroup aria-label="Size">
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="small" />
      small
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="medium" />
      medium
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="large" />
      large
    </label>
  </RadioGroup>
));

export const Disabled = meta.story(() => (
  <RadioGroup aria-label="Size" defaultValue="medium" disabled>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="small" />
      small
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="medium" />
      medium
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="large" />
      large
    </label>
  </RadioGroup>
));

export const InARow = meta.story(() => (
  <RadioGroup aria-label="Size" defaultValue="medium" className="flex w-fit gap-4">
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="small" />
      small
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="medium" />
      medium
    </label>
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <RadioGroupItem value="large" />
      large
    </label>
  </RadioGroup>
));

/** The value is the caller's: it is held in state, and the group says when it changes. */
export const Controlled = meta.story(() => {
  const [size, setSize] = useState('medium');
  return (
    <>
      <RadioGroup aria-label="Size" value={size} onValueChange={setSize}>
        <label className="flex w-fit items-center gap-2 text-[13px]">
          <RadioGroupItem value="small" />
          small
        </label>
        <label className="flex w-fit items-center gap-2 text-[13px]">
          <RadioGroupItem value="medium" />
          medium
        </label>
      </RadioGroup>
      <p className="text-muted-foreground mt-2 text-[13px]">Chosen: {size}</p>
    </>
  );
});
