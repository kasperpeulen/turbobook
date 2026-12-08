import { useState } from 'react';

// `@turbobook/react`, which the core's own stories reach as its preview file does.
import { Many } from '../../../../../react/src/index.tsx';
import preview from '../../../../.turbobook/preview.tsx';
import { ToggleGroup, ToggleGroupItem } from './toggle-group.tsx';

const meta = preview.meta({
  title: 'Shadcn/Toggle Group',
  tags: ['autodocs'],
  component: ToggleGroup,
  // A group is any number of items.
  subcomponents: (
    <ToggleGroup>
      <Many>
        <ToggleGroupItem value="item">Item</ToggleGroupItem>
      </Many>
    </ToggleGroup>
  ),
  argTypes: {
    variant: { control: 'inline-radio', options: ['default', 'outline'] },
    size: { control: 'inline-radio', options: ['sm', 'default', 'lg'] },
  },
});

/** One of the group is pressed at a time. */
export const Default = meta.story(() => (
  <ToggleGroup aria-label="Align" defaultValue={['center']}>
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="center">Center</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
));

export const Multiple = meta.story(() => (
  <ToggleGroup aria-label="Align" defaultValue={['left', 'right']} multiple>
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="center">Center</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
));

export const Outline = meta.story(() => (
  <ToggleGroup aria-label="Align" defaultValue={['center']} variant="outline">
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="center">Center</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
));

/** Without room between them the items are one control. */
export const Joined = meta.story(() => (
  <ToggleGroup aria-label="Align" defaultValue={['center']} variant="outline" spacing={0}>
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="center">Center</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
));

export const Small = meta.story(() => (
  <ToggleGroup aria-label="Align" defaultValue={['center']} variant="outline" spacing={0} size="sm">
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="center">Center</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
));

export const Vertical = meta.story(() => (
  <ToggleGroup
    aria-label="Align"
    defaultValue={['center']}
    variant="outline"
    spacing={0}
    orientation="vertical"
  >
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="center">Center</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
));

export const Disabled = meta.story(() => (
  <ToggleGroup aria-label="Align" defaultValue={['center']} variant="outline" disabled>
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="center">Center</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
));

/** The value is the caller's: it is held in state, and the group says when it changes. */
export const Controlled = meta.story(() => {
  const [value, setValue] = useState(['center']);
  return (
    <>
      <ToggleGroup aria-label="Align" value={value} onValueChange={setValue}>
        <ToggleGroupItem value="left">Left</ToggleGroupItem>
        <ToggleGroupItem value="center">Center</ToggleGroupItem>
        <ToggleGroupItem value="right">Right</ToggleGroupItem>
      </ToggleGroup>
      <p className="text-muted-foreground mt-2 text-[13px]">Aligned: {value.join(', ') || 'not'}</p>
    </>
  );
});
