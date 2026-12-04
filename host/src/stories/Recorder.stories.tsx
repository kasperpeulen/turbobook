import preview from '../../.storybook/preview';

import { Recorder } from './Recorder';

// Play functions that are hard on what records them and on the panel that shows them. Each one
// broke something once. `tools/interactions-check.mjs` checks them, and `tools/long-run.mjs` measures `Long`.
const meta = preview.meta({ title: 'Fixture/Recorder', component: Recorder });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits by itself between its steps. While it does, nothing holds it: the debugger must not say that it is held. */
export const WaitsByItself = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'A' }));
    await sleep(400);
    expect(canvas.getByLabelText('count')).toHaveTextContent('1');
    await sleep(400);
    await userEvent.click(canvas.getByRole('button', { name: 'B' }));
    expect(canvas.getByLabelText('count')).toHaveTextContent('2');
  },
});

/** A long run: one step per assertion, and a click before every tenth. `?args={"steps":2000}` makes it as long as is asked. */
export const Long = meta.story({
  args: { steps: 20 },
  play: async ({ args, canvas, userEvent, expect }) => {
    const button = canvas.getByRole('button', { name: 'A' });
    for (let i = 0; i < args.steps!; i++) {
      if (i % 10 === 0) await userEvent.click(button);
      expect(i).toBe(i);
    }
  },
});

/** Twenty assertions on a list of three thousand rows. A step keeps of it what a line shows. */
export const LargeValues = meta.story({
  play: async ({ expect }) => {
    const rows = Array.from({ length: 3000 }, (_, i) => ({ id: i, name: `item ${i}`, tags: ['a', 'b', 'c'] }));
    for (let i = 0; i < 20; i++) expect(rows).toEqual(rows);
    expect('x'.repeat(5000)).toHaveLength(5000);
  },
});

/** A dialog in a portal is not in the story's element. `within` reaches it. */
export const Portal = meta.story({
  play: async ({ canvas, within, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open dialog' }));
    const dialog = within(document.body).getByRole('dialog', { name: 'Settings' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(within(document.body).queryByRole('dialog')).not.toBeInTheDocument();
  },
});

/** Fails on purpose, three groups deep. The error is the assertion's, and is said once. */
export const FailsDeep = meta.story({
  play: async ({ canvas, userEvent, expect, step }) => {
    await step('Outer', async () => {
      await step('Inner', async () => {
        await userEvent.click(canvas.getByRole('button', { name: 'Styled' }));
        await step('Innermost', () => {
          expect(canvas.getByLabelText('count')).toHaveTextContent('99');
        });
      });
    });
  },
});

let runs = 0;
/** Every second run is shorter. A hold on a step that the next run does not have is not kept. */
export const Varies = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    runs++;
    await userEvent.click(canvas.getByRole('button', { name: 'A' }));
    if (runs % 2 === 1) {
      await userEvent.click(canvas.getByRole('button', { name: 'Styled' }));
      await userEvent.click(canvas.getByRole('button', { name: 'Styled' }));
    }
    await userEvent.click(canvas.getByRole('button', { name: 'B' }));
    expect(canvas.getByLabelText('count')).not.toHaveTextContent('0');
  },
});
