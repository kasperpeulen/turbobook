import { reports } from 'turbobook/contracts';
import { actionCalls } from 'turbobook/manager';

import { story } from '../../../.turbobook/fixtures.ts';
import { inManager, type Manager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import ActionsPanel from './panel.tsx';

const ID = 'example-button--primary';
const panel = (more: Manager = {}) =>
  inManager({
    path: 'story/$storyId/actions',
    url: `/story/${ID}/actions`,
    answers: { [`story/${ID}`]: story(ID) },
    ...more,
  });

/** What the story page of the tab reported: a call of an action, at a moment of a fixed day. */
const call = (name: string, args: unknown[], second: number) => ({
  def: actionCalls,
  storyId: ID,
  value: { name, args, at: Date.UTC(2026, 0, 15, 9, 30, second) },
});

const meta = preview.meta({
  title: 'Panels/Actions',
  component: ActionsPanel,
  parameters: { layout: 'fullscreen', ...panel() },
  // A time is written in the words and the time zone of whoever reads it. Here it is the same for everyone.
  beforeEach() {
    const { toLocaleTimeString } = Date.prototype;
    Date.prototype.toLocaleTimeString = function () {
      return this.toISOString().slice(11, 19);
    };
    return () => void (Date.prototype.toLocaleTimeString = toLocaleTimeString);
  },
});

/** Which args are actions is known on the server, from the story's last run. Nothing was called yet. */
export const NoCallsYet = meta.story({
  play: ({ canvas, expect }) => {
    expect(canvas.getByText('onClick')).toBeVisible();
    expect(canvas.queryAllByTestId('action')).toHaveLength(0);
  },
});

/** The calls of the newest run, in the order they happened, with what each was called with. "Clear" empties the log for this tab. */
export const WithCalls = meta.story({
  parameters: panel({
    reports: [
      { def: reports.render, storyId: ID, value: { phase: 'played', ms: 12 } },
      call('onClick', [{ event: 'click', target: '<button.storybook-button>' }], 1),
      call('onSubscribe', ['ada@example.com', { remember: true }], 4),
      call('onClick', [{ event: 'click', target: '<button.storybook-button>' }], 9),
    ],
  }),
  play: async ({ canvas, userEvent, expect }) => {
    expect(canvas.getAllByTestId('action')).toHaveLength(3);
    expect(canvas.getAllByTestId('action')[1]).toHaveTextContent(
      'onSubscribe(ada@example.com, {"remember":true})09:30:04',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    expect(canvas.queryAllByTestId('action')).toHaveLength(0);
    expect(canvas.queryByRole('button', { name: 'Clear' })).toBeNull();
  },
});

export const NoActionArgs = meta.story({
  parameters: panel({
    answers: {
      [`story/${ID}`]: story(ID, {
        prepared: {
          name: 'Primary',
          args: { label: 'Button' },
          argTypes: {},
          parameters: {},
          tags: [],
          globals: {},
          tested: false,
        },
      }),
    },
  }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByText('This story has no action args.')).toBeVisible();
  },
});
