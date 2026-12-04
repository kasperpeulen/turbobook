import preview from '../../.storybook/preview';

import { fn } from 'sb/test';

import { DRAFT, Subscribe } from './Subscribe';

// A play function that is a test: it asserts, names its steps, shows the story itself when
// something has to come first, and the stories of this form are checked once more afterwards.
// `tools/story-page.mjs` checks each of them, and the steps they report.
const meta = preview.meta({
  title: 'Fixture/Subscribe',
  component: Subscribe,
  args: { onSubscribe: fn() },
  // After every story of this form, whatever its play function did: the form says one thing at a time.
  afterEach: ({ canvas, expect }) => {
    expect(canvas.queryAllByRole('alert').length + canvas.queryAllByRole('status').length).toBeLessThanOrEqual(1);
  },
});

export const Default = meta.story();

/** Steps with a name, one inside another, and assertions on the page and on a spy. */
export const Subscribes = meta.story({
  play: async ({ args, canvas, userEvent, expect, step }) => {
    await step('Fill in the form', async () => {
      await userEvent.type(canvas.getByLabelText('Email'), 'ada@example.com');
      await step('Send it', async () => {
        await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
      });
    });
    await step('The form says thanks', async () => {
      expect(await canvas.findByRole('status')).toHaveTextContent('on its way to ada@example.com');
      expect(args.onSubscribe).toHaveBeenCalledWith('ada@example.com');
      expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
    });
  },
});

/** Fails on purpose: the form refuses this address, and the play function expects thanks. */
export const FailsAnAssertion = meta.story({
  play: async ({ canvas, userEvent, expect, step }) => {
    await step('Send something that is no address', async () => {
      await userEvent.type(canvas.getByLabelText('Email'), 'ada at example');
      await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    });
    expect(canvas.getByRole('alert')).toHaveTextContent('Thanks!');
  },
});

/** Does something before the story is shown: it saves a draft, and the form then opens with it. */
export const MountsItself = meta.story({
  play: async ({ mount, expect }) => {
    localStorage.setItem(DRAFT, 'grace@example.com');
    const canvas = await mount();
    expect(canvas.getByLabelText('Email')).toHaveValue('grace@example.com');
  },
});

/** Fails on purpose, in the check that runs after every story of this form: its play function leaves two messages. */
export const FailsAfterwards = meta.story({
  render: (args) => (
    <>
      <Subscribe {...args} />
      <p role="status">Saved.</p>
    </>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
  },
});
