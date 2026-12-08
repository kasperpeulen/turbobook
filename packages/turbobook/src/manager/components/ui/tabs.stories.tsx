import { useState } from 'react';

// `@turbobook/react`, which the core's own stories reach as its preview file does.
import { Many } from '../../../../../react/src/index.tsx';
import preview from '../../../../.turbobook/preview.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs.tsx';

const meta = preview.meta({
  title: 'Shadcn/Tabs',
  tags: ['autodocs'],
  component: Tabs,
  // One list of triggers, and then what each of them shows.
  subcomponents: (
    <Tabs>
      <TabsList>
        <Many>
          <TabsTrigger value="tab">Tab</TabsTrigger>
        </Many>
      </TabsList>
      <Many>
        <TabsContent value="tab">What the tab shows.</TabsContent>
      </Many>
    </Tabs>
  ),
});

/** A tab is chosen by a click; the arrow keys move between the tabs. One that is disabled cannot be chosen. */
export const Default = meta.story(() => (
  <Tabs defaultValue="controls">
    <TabsList>
      <TabsTrigger value="controls">Controls</TabsTrigger>
      <TabsTrigger value="actions">Actions</TabsTrigger>
      <TabsTrigger value="interactions" disabled>
        Interactions
      </TabsTrigger>
    </TabsList>
    <TabsContent value="controls">The args of the story.</TabsContent>
    <TabsContent value="actions">What the story called.</TabsContent>
  </Tabs>
));

/** The tabs as a line under the labels, as the addon panel has them. */
export const Line = meta.story(() => (
  <Tabs defaultValue="controls">
    <TabsList variant="line">
      <TabsTrigger value="controls">Controls</TabsTrigger>
      <TabsTrigger value="actions">Actions</TabsTrigger>
    </TabsList>
    <TabsContent value="controls">The args of the story.</TabsContent>
    <TabsContent value="actions">What the story called.</TabsContent>
  </Tabs>
));

/** Tabs one under the other. */
export const Vertical = meta.story(() => (
  <Tabs defaultValue="controls" orientation="vertical">
    <TabsList>
      <TabsTrigger value="controls">Controls</TabsTrigger>
      <TabsTrigger value="actions">Actions</TabsTrigger>
      <TabsTrigger value="interactions" disabled>
        Interactions
      </TabsTrigger>
    </TabsList>
    <TabsContent value="controls">The args of the story.</TabsContent>
    <TabsContent value="actions">What the story called.</TabsContent>
  </Tabs>
));

/** Which tab is open is the caller's: it is held in state, and the tabs say when it changes. */
export const Controlled = meta.story(() => {
  const [tab, setTab] = useState('controls');
  return (
    <>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="controls">Controls</TabsTrigger>
          <TabsTrigger value="actions">Actions</TabsTrigger>
        </TabsList>
        <TabsContent value="controls">The args of the story.</TabsContent>
        <TabsContent value="actions">What the story called.</TabsContent>
      </Tabs>
      <p className="text-muted-foreground mt-2 text-[13px]">Open: {tab}</p>
    </>
  );
});
