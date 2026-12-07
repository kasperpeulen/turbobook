import { useState } from 'react';

import preview from '../../../../.turbobook/preview.tsx';
import { Input } from './input.tsx';

const meta = preview.meta({
  title: 'Shadcn/Input',
  tags: ['autodocs'],
  component: Input,
  decorators: [(Story) => <div className="w-64">{Story()}</div>],
});

/** With its label, as a field is used. */
export const WithLabel = meta.story(() => (
  <label className="grid gap-1.5 text-[13px]">
    Name
    <Input placeholder="Ada Lovelace" />
  </label>
));

export const Empty = meta.story(() => <Input aria-label="Name" placeholder="Edit string..." />);
export const WithValue = meta.story(() => <Input aria-label="Name" defaultValue="Ada Lovelace" />);
export const Disabled = meta.story(() => (
  <Input aria-label="Name" defaultValue="Ada Lovelace" disabled />
));
export const Invalid = meta.story(() => (
  <Input aria-label="Name" defaultValue="ada at example" aria-invalid />
));
export const Number = meta.story(() => (
  <Input type="number" aria-label="Count" defaultValue={42} min={0} max={100} />
));
export const File = meta.story(() => <Input type="file" aria-label="Avatar" />);

/** The text is the caller's: it is held in state, and the input says when it changes. */
export const Controlled = meta.story(() => {
  const [name, setName] = useState('Ada');
  return (
    <label className="grid gap-1.5 text-[13px]">
      Name
      <Input value={name} onChange={(event) => setName(event.target.value)} />
      <span className="text-muted-foreground">Hello, {name || 'you'}</span>
    </label>
  );
});
