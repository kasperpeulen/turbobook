import preview from '../../../../.turbobook/preview.tsx';
import { Textarea } from './textarea.tsx';

const meta = preview.meta({
  title: 'Shadcn/Textarea',
  tags: ['autodocs'],
  component: Textarea,
  decorators: [(Story) => <div className="w-64">{Story()}</div>],
});

export const Empty = meta.story(() => (
  <Textarea aria-label="Description" placeholder="Edit string..." />
));

/** The field is as tall as its text. */
export const WithValue = meta.story(() => (
  <Textarea
    aria-label="Description"
    defaultValue={
      'A story captures the rendered state of a UI component.\n\nDevelopers write several stories per component, one for each state it can be in.'
    }
  />
));
export const Disabled = meta.story(() => (
  <Textarea aria-label="Description" defaultValue="It cannot be changed." disabled />
));
export const Invalid = meta.story(() => (
  <Textarea aria-label="Description" defaultValue='{ "not": json' aria-invalid />
));
