import preview from '../../../../.turbobook/preview.tsx';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from './native-select.tsx';

const meta = preview.meta({
  title: 'Shadcn/Native Select',
  tags: ['autodocs'],
  component: NativeSelect,
});

export const Default = meta.story(() => (
  <NativeSelect aria-label="Size" defaultValue="medium">
    <NativeSelectOption value="small">small</NativeSelectOption>
    <NativeSelectOption value="medium">medium</NativeSelectOption>
    <NativeSelectOption value="large">large</NativeSelectOption>
  </NativeSelect>
));

export const Small = meta.story(() => (
  <NativeSelect aria-label="Size" defaultValue="medium" size="sm">
    <NativeSelectOption value="small">small</NativeSelectOption>
    <NativeSelectOption value="medium">medium</NativeSelectOption>
    <NativeSelectOption value="large">large</NativeSelectOption>
  </NativeSelect>
));

export const Disabled = meta.story(() => (
  <NativeSelect aria-label="Size" defaultValue="medium" disabled>
    <NativeSelectOption value="small">small</NativeSelectOption>
    <NativeSelectOption value="medium">medium</NativeSelectOption>
    <NativeSelectOption value="large">large</NativeSelectOption>
  </NativeSelect>
));

export const Invalid = meta.story(() => (
  <NativeSelect aria-label="Size" defaultValue="medium" aria-invalid>
    <NativeSelectOption value="small">small</NativeSelectOption>
    <NativeSelectOption value="medium">medium</NativeSelectOption>
    <NativeSelectOption value="large">large</NativeSelectOption>
  </NativeSelect>
));

export const WithGroups = meta.story(() => (
  <NativeSelect aria-label="Viewport" defaultValue="tablet">
    <NativeSelectOptGroup label="Mobile">
      <NativeSelectOption value="small">Small mobile</NativeSelectOption>
      <NativeSelectOption value="large">Large mobile</NativeSelectOption>
    </NativeSelectOptGroup>
    <NativeSelectOptGroup label="Larger">
      <NativeSelectOption value="tablet">Tablet</NativeSelectOption>
      <NativeSelectOption value="desktop">Desktop</NativeSelectOption>
    </NativeSelectOptGroup>
  </NativeSelect>
));
