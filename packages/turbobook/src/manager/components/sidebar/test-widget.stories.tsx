import { FOUND } from '../../../../.turbobook/fixtures.ts';
import { at, inManager } from '../../../../.turbobook/in-manager.tsx';
import preview from '../../../../.turbobook/preview.tsx';
import type { TestRun } from '../../../shared/contracts.ts';
import { TestWidget } from './test-widget.tsx';

/** The panels whose fact the widget has a line for, as the project of this Turbobook has them. */
const PANELS = [
  { name: 'controls', title: 'Controls' },
  { name: 'interactions', title: 'Interactions', fact: 'core/test' },
  { name: 'accessibility', title: 'Accessibility', fact: 'a11y/result' },
];
const run = (more: Partial<TestRun> = {}): TestRun => ({
  total: 0,
  done: 0,
  running: false,
  watching: false,
  ...more,
});
/** A manager with a server that stays (dev), the run it tells of, and what the runs found. */
const server = (tests: TestRun, found = {}, url = '/story/example-button--primary/controls') =>
  inManager({ url, live: true, panels: PANELS, answers: { tests, found } });

const meta = preview.meta({
  title: 'Sidebar/Test Widget',
  component: TestWidget,
  parameters: server(run()),
  // At the foot of a sidebar, as in the manager. It opens upwards.
  decorators: [
    (Story) => (
      <div className="bg-sidebar flex h-[300px] w-[300px] flex-col justify-end">{Story()}</div>
    ),
  ],
  args: { counts: {} },
});

/** Nobody has asked for a run: the button, and nothing else. */
export const NotRun = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    expect(canvas.getByRole('button', { name: 'Run tests' })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Expand testing module' }));
    expect(canvas.getByTestId('tests-said')).toHaveTextContent('Not run');
    expect(await canvas.findByRole('button', { name: 'Watch mode' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  },
});

/** The server started again, and keeps what an earlier run found: the widget does not say that nothing ran. */
export const AfterARestart = meta.story({
  parameters: server(run(), FOUND),
  args: { counts: { error: 1, warning: 1 } },
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Expand testing module' }));
    expect(canvas.getByTestId('tests-said')).toHaveTextContent('From an earlier run');
  },
});

/** A run under way: how far it is, the ring around the stop button, and the light around the card. */
export const Running = meta.story({
  parameters: server(run({ total: 59, done: 23, running: true }), FOUND),
  args: { counts: { error: 1, warning: 1 } },
  play: async ({ canvas, userEvent, expect }) => {
    expect(canvas.getByRole('button', { name: 'Running...' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Expand testing module' }));
    expect(canvas.getByTestId('tests-said')).toHaveTextContent('Testing... 23/59');
    expect(await canvas.findByRole('button', { name: 'Stop test run' })).toBeVisible();
  },
});

/** The run is over, and found a test that failed and a warning of the accessibility check. */
export const WithFailures = meta.story({
  parameters: server(run({ total: 59, done: 59, ms: 4100 }), FOUND),
  args: { counts: { error: 1, warning: 1 } },
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Expand testing module' }));
    expect(canvas.getByTestId('tests-said')).toHaveTextContent('Ran 59 tests in 4.1 s');
    expect(canvas.getByTestId('tests-found-interactions')).toHaveAttribute(
      'href',
      '/story/example-forms-subscribe--fails-an-assertion/interactions',
    );
    expect(canvas.getByTestId('tests-errors')).toHaveTextContent('1');
  },
});

/** A count narrows the sidebar to the stories with that status, in the URL. Pressed, it is lit. */
export const NarrowedToErrors = meta.story({
  parameters: server(
    run({ total: 59, done: 59, ms: 4100 }),
    FOUND,
    at('/story/example-button--primary/controls', { status: 'error' }),
  ),
  args: { counts: { error: 1, warning: 1 } },
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    expect(canvas.getByTestId('tests-errors')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByTestId('tests-errors'));
    await waitFor(() => expect(loaded.manager.router.state.location.search.status).toBeUndefined());
  },
});

/** Watch mode is on: a save runs the stories it reached. */
export const Watching = meta.story({
  parameters: server(run({ total: 4, done: 4, ms: 190, watching: true }), FOUND),
  args: { counts: { error: 1, warning: 1 } },
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Expand testing module' }));
    expect(await canvas.findByRole('button', { name: 'Watch mode' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
});

/** A static build: the run of its build, and nothing to ask for. */
export const InAStaticBuild = meta.story({
  parameters: inManager({
    url: '/story/example-button--primary/controls',
    panels: PANELS,
    answers: { tests: run({ total: 59, done: 59, ms: 4100 }), found: FOUND },
  }),
  args: { counts: { error: 1, warning: 1 } },
  play: async ({ canvas, userEvent, expect }) => {
    expect(canvas.queryByRole('button', { name: 'Run tests' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Expand testing module' }));
    expect(await canvas.findByRole('heading', {})).toHaveTextContent(
      'Component tests of this build',
    );
    expect(canvas.queryByRole('button', { name: 'Watch mode' })).toBeNull();
  },
});
