import { code } from '../../../.turbobook/fixtures.ts';
import { at, inManager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import ControlsPanel, { loader } from './panel.tsx';
import { ROWS } from './table.stories.tsx';

const ID = 'example-button--primary';
const url = `/story/${ID}`;
/**
 * The server's answer at `controls/<story id>`: what the story's file says of it, how it is drawn,
 * the rows it worked out, and the story's own args.
 */
const answers = {
  [`controls/${ID}`]: {
    name: 'Primary',
    description: '<p>The one thing a page asks of its reader. A page has one.</p>',
    code: code('<Button primary label="Button" />', 'jsx'),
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
    ...inManager({ path: 'story/$storyId', url, answers }),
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

/**
 * Above the controls stands what the story's file says of it, and then how it is drawn. That is an
 * editor: what is typed there is the tab's, and every frame of the story in the tab draws it. The
 * Reset in the table's corner puts the code back with the args.
 */
export const TheCodeIsEdited = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor }) => {
    const description = canvas.getByTestId('story-description');
    const story = canvas.getByTestId('story-code');
    const follows = (first: Element, second: Element) =>
      expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    follows(description, story);
    follows(story, canvas.getByTestId('controls'));
    expect(canvas.getByRole('button', { name: 'Copy code' })).toBeVisible();
    // The editor is loaded when code is first shown, which on a machine that is busy takes a while.
    const editor = await canvas.findByRole(
      'textbox',
      { name: 'Code of Primary' },
      { timeout: 5000 },
    );
    const reset = canvas.getByRole('button', { name: 'Reset controls' });
    expect(reset).toHaveAttribute('aria-disabled', 'true');
    const type = async (text: string) => {
      await userEvent.click(editor);
      await userEvent.keyboard('{Control>}a{/Control}');
      await userEvent.paste(text);
    };
    await type('<Button label="Typed here" />');
    // The compiler is loaded at the first key.
    await waitFor(() => expect(reset).not.toHaveAttribute('aria-disabled', 'true'), {
      timeout: 5000,
    });
    expect(canvas.queryByRole('alert')).toBeNull();
    // The JSX that was typed has its props written in it, so the controls are off until Reset.
    const label = canvas.getByRole('textbox', { name: 'Set label' });
    expect(label).toBeDisabled();
    expect(canvas.getByTestId('controls-off')).toBeVisible();
    // What does not compile is said under the code, and is put back like anything else.
    await type('<Button label="Typed');
    expect(await canvas.findByRole('alert')).toHaveTextContent('This does not compile');
    await userEvent.click(reset);
    await waitFor(() => expect(editor).toHaveTextContent('<Button primary label="Button" />'));
    expect(canvas.queryByRole('alert')).toBeNull();
    expect(reset).toHaveAttribute('aria-disabled', 'true');
    expect(label).toBeEnabled();
  },
});

const GROUP = `<ToggleGroup aria-label="Align">
  <ToggleGroupItem value="left">Left</ToggleGroupItem>
  <ToggleGroupItem value="right">Right</ToggleGroupItem>
</ToggleGroup>`;
const item = { is: 'element', name: 'ToggleGroupItem', attributes: ' value="item"', text: 'Item' };

/**
 * A story that is drawn by JSX has the controls of an element of its code, and where the meta's
 * `subcomponents` says what that element can hold, the row under its name offers it: one more,
 * one out, and each name is a way to that element's controls.
 */
export const WhatAnElementHolds = meta.story({
  parameters: inManager({
    path: 'story/$storyId',
    url,
    answers: {
      [`controls/${ID}`]: {
        name: 'Default',
        rows: [],
        args: {},
        props: [],
        component: 'ToggleGroup',
        // A group is any number of items.
        subcomponents: {
          is: 'element',
          name: 'ToggleGroup',
          attributes: '',
          parts: [{ is: 'many', parts: [{ ...item, parts: [] }] }],
        },
        code: {
          ...code(GROUP, 'jsx'),
          element: {
            name: 'ToggleGroup',
            at: 0,
            props: { 'aria-label': 'Align' },
            within: [],
            holds: [
              { name: 'ToggleGroupItem', at: GROUP.indexOf('<ToggleGroupItem') },
              { name: 'ToggleGroupItem', at: GROUP.lastIndexOf('<ToggleGroupItem') },
            ],
          },
        },
      },
    },
  }),
  play: async ({ canvas, userEvent, expect, waitFor }) => {
    const out = () => canvas.queryAllByRole('button', { name: 'Take ToggleGroupItem out' });
    expect(out()).toHaveLength(2);
    // The editor and the compiler are loaded at the first step.
    await userEvent.click(canvas.getByRole('button', { name: 'Put a ToggleGroupItem in' }));
    await waitFor(() => expect(out()).toHaveLength(3), { timeout: 5000 });
    // What is put in is the element as the tree writes it.
    expect(canvas.getByTestId('story-code')).toHaveTextContent('value="item">Item<');
    await userEvent.click(out()[0]);
    await waitFor(() => expect(out()).toHaveLength(2));
    expect(canvas.getByTestId('story-code')).not.toHaveTextContent('Left');
    await userEvent.click(canvas.getAllByRole('button', { name: 'ToggleGroupItem' })[0]);
    await waitFor(() =>
      expect(canvas.getByTestId('controls-of')).toHaveTextContent(/ToggleGroup>.*ToggleGroupItem>/),
    );
    expect(canvas.queryByTestId('subcomponents')).toBeNull();
  },
});

/** A link is the whole state: the args of the URL are in the controls. */
export const ArgsFromTheUrl = meta.story({
  parameters: inManager({
    path: 'story/$storyId',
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
    path: 'story/$storyId',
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
        name: 'Primary',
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
    path: 'story/$storyId',
    url: '/story/example-button--gone',
    loader,
  }),
  play: async ({ canvas, expect }) => {
    expect(await canvas.findByRole('alert')).toHaveTextContent(
      'There is no answer at api/controls/example-button--gone.json.',
    );
  },
});
