import { showStory, updateArgs } from 'turbobook/preview';
import { fn } from 'turbobook/test';
import { h } from 'vue';

import preview from '../../.turbobook/preview';
import Greeting from './Greeting.vue';

// One story per thing a story page does besides rendering: the lifecycle of a run, globals, what a
// story asks of its host, and the ways a story fails. `tools/story-page.ts` checks each of them.
const meta = preview.meta({
  title: 'Fixture/Greeting',
  component: Greeting,
  args: { name: 'world', onRename: fn() },
  decorators: [
    (Story, { globals }) =>
      h(
        'div',
        {
          'data-theme': globals.theme,
          style: {
            padding: '16px',
            borderRadius: '8px',
            background: globals.theme === 'dark' ? '#1b1c1d' : '#f6f9fc',
            color: globals.theme === 'dark' ? '#fff' : '#2e3438',
          },
        },
        h(Story),
      ),
  ],
});

export const Default = meta.story();

/** A loader, a `beforeEach` with a cleanup, and a play function that types a name. */
export const Played = meta.story({
  loaders: [async () => ({ greeting: 'Hello' })],
  beforeEach() {
    document.documentElement.dataset.before = 'set';
    return () => {
      document.documentElement.dataset.before = 'cleaned up';
    };
  },
  render: (args, { loaded }) => h(Greeting, { ...args, greeting: loaded.greeting }),
  play: async ({ canvas, userEvent, step }) => {
    await step('Type another name', async () => {
      const input = canvas.getByLabelText('Name');
      await userEvent.clear(input);
      await userEvent.type(input, 'Storybook');
    });
  },
});

/** Sets a global for itself. It wins over what the toolbar says. */
export const Dark = meta.story({ globals: { theme: 'dark' } });

/** Typing changes the story's own args: the story asks its host, and the host navigates it. */
export const UpdatesItsArgs = meta.story({
  render: (args) => h(Greeting, { ...args, onRename: (name: string) => updateArgs({ name }) }),
});

/**
 * The same, with an input that holds no value of its own: what it shows is the arg, so every key
 * goes to the host and comes back before it is seen.
 */
export const ControlledByItsArgs = meta.story({
  render: (args) =>
    h('label', { style: { font: '14px system-ui' } }, [
      `${args.greeting ?? 'Hi'}, `,
      h('input', {
        'aria-label': 'Name',
        value: args.name,
        onInput: (event: Event) => updateArgs({ name: (event.target as HTMLInputElement).value }),
      }),
    ]),
});

/** A number that a range control changes many times a second, to see how a drag looks. */
export const Sized = meta.story({
  args: { name: '40' },
  argTypes: { name: { control: { type: 'range', min: 10, max: 100, step: 1 } } },
  render: (args) =>
    h('div', { style: { font: '14px system-ui' } }, [
      h('div', {
        style: {
          width: `${Number(args.name) * 6}px`,
          height: '48px',
          borderRadius: '8px',
          background: '#029cfd',
        },
      }),
      h('p', { style: { margin: '8px 0 0' } }, args.name),
    ]),
});

export const LinksToAnother = meta.story({
  render: (args) => [
    h(Greeting, args),
    h(
      'p',
      h(
        'button',
        { type: 'button', onClick: () => showStory('fixture-greeting--played') },
        'Show the played story',
      ),
    ),
  ],
});

/** Gets a document of its own: nothing an earlier story did is in it. */
export const Isolated = meta.story({ parameters: { isolate: true } });

export const Throws = meta.story({
  tags: ['!test'],
  render: () => {
    throw new Error('This story throws while it renders.');
  },
});

export const FailsInPlay = meta.story({
  tags: ['!test'],
  play: async ({ canvas }) => {
    canvas.getByRole('button', { name: 'A button that is not there' });
  },
});

/** Its play function clicks for a second and a half, unless the run is told to stop before that. */
export const PlaysOn = meta.story({
  play: async ({ canvas, userEvent }) => {
    for (let click = 0; click < 75; click++) {
      await userEvent.click(canvas.getByRole('button', { name: /Clicked/ }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  },
});

/** Its play function waits a second and a half and cannot be stopped. A story that comes after it in that time gets a fresh document. */
export const StopsLate = meta.story({
  play: () => new Promise((resolve) => setTimeout(resolve, 1500)),
});
