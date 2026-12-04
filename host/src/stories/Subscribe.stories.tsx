import { expect, fn, spyOn, userEvent, waitFor, within } from 'turbobook/test';

import preview from '../../.turbobook/preview';
import { DRAFT, Subscribe } from './Subscribe';

// A play function that is a test: it asserts, names its steps, shows the story itself when
// something has to come first, and the stories of this form are checked once more afterwards.
// `tools/story-page.ts` checks each of them, the steps they report and the summary of the run.
const meta = preview.meta({
  title: 'Fixture/Subscribe',
  component: Subscribe,
  args: { onSubscribe: fn() },
  // After every story of this form, whatever its play function did: the form says one thing at a time.
  afterEach: ({ canvas, expect }) => {
    expect(
      canvas.queryAllByRole('alert').length + canvas.queryAllByRole('status').length,
    ).toBeLessThanOrEqual(1);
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
  tags: ['!test'],
  play: async ({ canvas, userEvent, expect, step }) => {
    await step('Send something that is no address', async () => {
      await userEvent.type(canvas.getByLabelText('Email'), 'ada at example');
      await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    });
    expect(canvas.getByRole('alert')).toHaveTextContent('Thanks!');
  },
});

/** Fails on purpose, with two values to compare: the message says both in full, as a diff. */
export const FailsWithDiff = meta.story({
  tags: ['!test'],
  play: async ({ canvas, userEvent, expect }) => {
    const email = canvas.getByLabelText<HTMLInputElement>('Email');
    await userEvent.type(email, 'ada@example.com');
    await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    const status = await canvas.findByRole('status');
    expect({ email: email.value, button: 'Subscribe', says: status.textContent }).toEqual({
      email: 'grace@example.com',
      button: 'Subscribe',
      says: 'Thanks! A confirmation is on its way to grace@example.com.',
    });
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

/**
 * `waitFor` waits for something that is no element, and `spyOn` watches a method the story was not
 * given as an arg. Written as for Storybook: the tools are imported, and report their steps all the same.
 */
export const WaitsAndSpies = meta.story({
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const saved = spyOn(Storage.prototype, 'setItem');
    await userEvent.type(canvas.getByLabelText('Email'), 'ada@example.com');
    expect(saved).toHaveBeenLastCalledWith(DRAFT, 'ada@example.com');
    await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    await waitFor(() => expect(args.onSubscribe).toHaveBeenCalledWith('ada@example.com'));
  },
});

/** A `waitFor` that gives up on a callback which is itself still waiting. What the play function does after that is reported like the rest. */
export const GivesUpWaiting = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor }) => {
    await expect(
      waitFor(() => canvas.findByRole('status', {}, { timeout: 250 }), { timeout: 50 }),
    ).rejects.toThrow();
    await userEvent.type(canvas.getByLabelText('Email'), 'ada@example.com');
    await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    expect(await canvas.findByRole('status')).toHaveTextContent('ada@example.com');
  },
});

/** Fails on purpose: what it waits for never comes. */
export const FailsWaiting = meta.story({
  tags: ['!test'],
  play: async ({ canvas, userEvent, expect, waitFor }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('Thanks!'), {
      timeout: 300,
    });
  },
});

/** Fails on purpose, in the check that runs after every story of this form: its play function leaves two messages. */
export const FailsAfterwards = meta.story({
  tags: ['!test'],
  render: (args) => (
    <>
      <Subscribe {...args} />
      <p role="status">Saved.</p>
    </>
  ),
  // A `userEvent` of the play function's own making reports its steps like the one it was made from.
  play: async ({ canvas, userEvent }) => {
    const user = userEvent.setup({ skipHover: true });
    await user.click(canvas.getByRole('button', { name: 'Subscribe' }));
  },
});
