import preview from '../../../../.turbobook/preview.tsx';
import { fn } from 'turbobook/test';

import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs.tsx';

const meta = preview.meta({
  title: 'Shadcn/Tabs',
  tags: ['autodocs'],
  component: Tabs,
  args: {
    defaultValue: 'controls',
    onValueChange: fn(),
    children: (
      <>
        <TabsList>
          <TabsTrigger value="controls">Controls</TabsTrigger>
          <TabsTrigger value="actions">Actions</TabsTrigger>
          <TabsTrigger value="interactions" disabled>
            Interactions
          </TabsTrigger>
        </TabsList>
        <TabsContent value="controls">The args of the story.</TabsContent>
        <TabsContent value="actions">What the story called.</TabsContent>
      </>
    ),
  },
});

/** A tab is chosen by a click; the arrow keys move between the tabs. One that is disabled cannot be chosen. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('tab', { name: 'Actions' }));
    expect(canvas.getByText('What the story called.')).toBeVisible();
    expect(args.onValueChange).toHaveBeenCalledWith('actions', expect.anything());
    await userEvent.keyboard('{ArrowLeft}');
    expect(canvas.getByRole('tab', { name: 'Controls' })).toHaveFocus();
  },
});

/** The tabs as a line under the labels, as the addon panel has them. */
export const Line = meta.story({
  args: {
    defaultValue: 'controls',
    children: (
      <TabsList variant="line">
        <TabsTrigger value="controls">Controls</TabsTrigger>
        <TabsTrigger value="actions">Actions</TabsTrigger>
      </TabsList>
    ),
  },
});

/** Tabs one under the other. */
export const Vertical = meta.story({ args: { orientation: 'vertical' } });
