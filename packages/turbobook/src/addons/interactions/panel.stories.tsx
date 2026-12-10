import { reports, type Step } from 'turbobook/contracts';

import { story } from '../../../.turbobook/fixtures.ts';
import { inManager, type Manager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import InteractionsPanel from './panel.tsx';

const ID = 'example-forms-subscribe--subscribes';
const entry = (more: Record<string, unknown> = {}) =>
  story(ID, {
    title: 'Example/Forms/Subscribe',
    name: 'Subscribes',
    importPath: '/src/stories/Subscribe.stories.tsx',
    prepared: {
      name: 'Subscribes',
      args: {},
      argTypes: {},
      parameters: {},
      tags: [],
      globals: {},
      tested: true,
    },
    ...more,
  });

const input = { $element: 'input#email' };
const button = { $element: 'button.subscribe' };
/** The test of a form, as a run reports it: two groups the author named, and in them what was called. */
const STEPS: Extract<Step, { status: 'passed' | 'failed' }>[] = [
  { id: 1, name: 'step', args: ['Fill in the form'], waits: true, status: 'passed', ms: 96 },
  { id: 2, parent: 1, name: 'canvas.getByLabelText', args: ['Email'], status: 'passed', ms: 3 },
  {
    id: 3,
    parent: 1,
    name: 'userEvent.type',
    args: [input, 'ada@example.com'],
    waits: true,
    status: 'passed',
    ms: 82,
  },
  { id: 4, parent: 1, name: 'step', args: ['Send it'], waits: true, status: 'passed', ms: 9 },
  {
    id: 5,
    parent: 4,
    name: 'userEvent.click',
    args: [button],
    waits: true,
    status: 'passed',
    ms: 8,
  },
  { id: 6, name: 'step', args: ['The form says thanks'], waits: true, status: 'passed', ms: 14 },
  {
    id: 7,
    parent: 6,
    name: 'canvas.findByRole',
    args: ['status'],
    waits: true,
    status: 'passed',
    ms: 12,
  },
  {
    id: 8,
    parent: 6,
    name: 'expect.toHaveTextContent',
    args: ['on its way to ada@example.com'],
    subject: { $element: 'p.thanks' },
    status: 'passed',
    ms: 0,
  },
  {
    id: 9,
    parent: 6,
    name: 'expect.toHaveBeenCalledWith',
    args: ['ada@example.com'],
    subject: { $fn: 'onSubscribe' },
    status: 'passed',
    ms: 0,
  },
];

const error = {
  message:
    'expect(element).toHaveTextContent()\n\nExpected element to have text content:\n  Thanks!\nReceived:\n  Enter an email address.',
  at: { file: '/src/stories/Subscribe.stories.tsx', line: 46, column: 39 },
};
const FAILED: Step[] = [
  ...STEPS.slice(0, 7),
  {
    id: 8,
    parent: 6,
    name: 'expect.toHaveTextContent',
    args: ['Thanks!'],
    subject: { $element: 'p.thanks' },
    status: 'failed',
    ms: 1,
    error,
  },
].map((step) => (step.id === 6 ? { ...step, status: 'failed', error } : step)) as Step[];

/** The server's answers: the test its run kept, and in the story's own answer how that run ended. */
const panel = (answer: { test: unknown; error: unknown }, more: Manager = {}) =>
  inManager({
    path: 'story/$storyId',
    url: `/story/${ID}?panel=interactions`,
    ...more,
    answers: {
      [`story/${ID}`]: {
        ...entry(),
        ...(answer.error
          ? { render: { phase: 'failed', status: 'error', error: answer.error } }
          : answer.test
            ? { render: { phase: 'played' } }
            : {}),
      },
      [`interactions/${ID}`]: answer,
      ...more.answers,
    },
  });
const passed = { test: { status: 'success', count: STEPS.length, steps: STEPS }, error: null };

const meta = preview.meta({
  title: 'Panels/Interactions/Panel',
  component: InteractionsPanel,
  parameters: { layout: 'fullscreen', ...panel(passed) },
});

/** The steps of the last run the server kept: the page arrives with the list. Nothing runs in this tab, so only "Rerun" and the way back have something to do. */
export const Passed = meta.story({
  play: ({ canvas, expect }) => {
    expect(canvas.getByTestId('test-status')).toHaveTextContent('pass');
    expect(canvas.getAllByRole('listitem')).toHaveLength(9);
    expect(canvas.getByRole('button', { name: 'Go forward' })).toBeDisabled();
    expect(canvas.getByRole('button', { name: 'Rerun' })).toBeEnabled();
    // Without a server to open an editor, the file is named and is no button.
    expect(canvas.getByTestId('place')).toHaveTextContent('Subscribe.stories.tsx');
  },
});

/** The step that failed says why, in the library's own words, and where in the author's file. */
export const Failed = meta.story({
  parameters: panel({ test: { status: 'error', count: FAILED.length, steps: FAILED }, error }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByTestId('test-status')).toHaveTextContent('fail');
    expect(canvas.getAllByTestId('step-error')).toHaveLength(2);
  },
});

/** With a dev server, a place in the author's code is a button that opens it in their editor. */
export const FailedInDev = meta.story({
  parameters: panel(
    { test: { status: 'error', count: FAILED.length, steps: FAILED }, error },
    { live: true },
  ),
  play: ({ canvas, expect }) => {
    expect(canvas.getAllByRole('button', { name: /Subscribe\.stories\.tsx/ })).toHaveLength(3);
  },
});

/** A play function can throw outside every step. Then the run says what it failed with. */
export const FailedOutsideAStep = meta.story({
  parameters: panel({
    test: null,
    error: {
      message: "Cannot read properties of undefined (reading 'email')",
      at: { file: '/src/stories/Subscribe.stories.tsx', line: 31, column: 12 },
    },
  }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByTestId('run-error')).toHaveTextContent(
      'The story failed outside a step of its test',
    );
  },
});

/** The story page of this tab is running the story: the steps it has come to, and the rest as the last run left them. */
export const Running = meta.story({
  parameters: panel(passed, {
    reports: [
      { def: reports.render, storyId: ID, value: { phase: 'rendered', ms: 20 } },
      ...STEPS.slice(0, 3).map(({ status, ms, ...call }) => ({
        def: reports.steps,
        storyId: ID,
        value: { ...call, status: 'running' },
      })),
      { def: reports.steps, storyId: ID, value: { id: 2, status: 'passed', ms: 3 } },
    ],
  }),
  play: ({ canvas, expect }) => {
    expect(canvas.getAllByRole('listitem')).toHaveLength(9);
    expect(canvas.getByLabelText('running', { selector: '[data-step="3"] *' })).toBeVisible();
  },
});

/** A click on a step holds the next run before it: the debugger asks for a rerun, and the rows that have not run yet wait. */
export const HeldBeforeAStep = meta.story({
  parameters: panel(passed, {
    reports: [
      { def: reports.render, storyId: ID, value: { phase: 'rendered', ms: 20 } },
      ...STEPS.slice(0, 3).flatMap(({ status, ms, ...call }) => [
        { def: reports.steps, storyId: ID, value: { ...call, status: 'running' } },
        ...(call.id === 1
          ? []
          : [{ def: reports.steps, storyId: ID, value: { id: call.id, status, ms } }]),
      ]),
    ],
  }),
  play: async ({ canvas, userEvent, expect }) => {
    // Step 4 is the next that can wait. Holding before it means: after step 3.
    await userEvent.click(canvas.getByRole('button', { name: /Send it/ }));
    expect(canvas.getByTestId('test-status')).toHaveTextContent('paused');
    expect(canvas.getByRole('separator', { name: 'The play function is held here' })).toBeVisible();
    expect(canvas.getByRole('button', { name: 'Go to end' })).toBeEnabled();
  },
});

export const NoTest = meta.story({
  parameters: panel(
    { test: null, error: null },
    {
      answers: {
        [`story/${ID}`]: entry({
          prepared: {
            name: 'Empty',
            args: {},
            argTypes: {},
            parameters: {},
            tags: [],
            globals: {},
            tested: false,
          },
        }),
      },
    },
  ),
  play: ({ canvas, expect }) => {
    expect(canvas.getByText('This story has no test')).toBeVisible();
  },
});

/** A test that used none of the tools of its context has run, and has nothing to list. */
export const NoSteps = meta.story({
  parameters: panel({ test: { status: 'success', count: 0, steps: [] }, error: null }),
});
