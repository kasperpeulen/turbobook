import { at, inManager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import ControlsPanel, { loader } from './panel.tsx';
import { ROWS } from './table.stories.tsx';

const ID = 'example-button--primary';
const url = `/story/${ID}/controls`;
/** The server's answer at `controls/<story id>`: the rows it worked out, and the story's own args. */
const answers = {
  [`controls/${ID}`]: {
    rows: ROWS,
    args: { label: 'Button', primary: true, size: 'medium', padding: 8, gap: 4 },
    props: [],
  },
};

const meta = preview.meta({
  title: 'Panels/Controls/Panel',
  component: ControlsPanel,
  parameters: {
    layout: 'fullscreen',
    ...inManager({ path: 'story/$storyId/controls', url, answers }),
  },
});

/** The table, wired: a control changes an arg of the session, and the URL follows. The session holds only what differs from the story's own. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    const args = () => loaded.manager.router.state.location.search.args;
    const label = canvas.getByRole('textbox', { name: 'Set label' });
    await userEvent.type(label, '!');
    expect(label).toHaveValue('Button!');
    await waitFor(() => expect(args()).toEqual({ label: 'Button!' }));
    // Typed back to the story's own value, the arg is no longer held.
    await userEvent.type(label, '{Backspace}');
    await waitFor(() => expect(args()).toBeUndefined());
    expect(canvas.getByRole('button', { name: 'Reset controls' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  },
});

/** A link is the whole state: the args of the URL are in the controls. */
export const ArgsFromTheUrl = meta.story({
  parameters: inManager({
    path: 'story/$storyId/controls',
    url: at(url, { args: { label: 'Send', size: 'large' } }),
    answers,
  }),
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    expect(canvas.getByRole('textbox', { name: 'Set label' })).toHaveValue('Send');
    expect(canvas.getByRole('radio', { name: 'large' })).toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: 'Reset controls' }));
    expect(canvas.getByRole('textbox', { name: 'Set label' })).toHaveValue('Button');
    await waitFor(() => expect(loaded.manager.router.state.location.search.args).toBeUndefined());
  },
});

/** A row that is there while a global has a value: `if: { global: 'theme', eq: 'dark' }`. */
export const ARowThatDependsOnAGlobal = meta.story({
  parameters: inManager({
    path: 'story/$storyId/controls',
    url: at(url, { globals: { theme: 'dark' } }),
    answers: {
      [`controls/${ID}`]: {
        rows: [
          ...ROWS.slice(0, 2),
          {
            name: 'glow',
            description: 'Only in the dark theme.',
            required: false,
            type: 'boolean',
            readonly: false,
            if: { global: 'theme', eq: 'dark' },
            control: { type: 'boolean' },
          },
        ],
        args: { label: 'Button', primary: true },
        props: [],
      },
    },
  }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('group', { name: 'Set glow' })).toBeVisible();
  },
});

/** The server has no story with this id: the panel has nothing to read, and its route says so. */
export const NoAnswer = meta.story({
  parameters: inManager({
    path: 'story/$storyId/controls',
    url: '/story/example-button--gone/controls',
    loader,
  }),
  play: async ({ canvas, expect }) => {
    expect(await canvas.findByRole('alert')).toHaveTextContent(
      'There is no answer at api/controls/example-button--gone.json.',
    );
  },
});
