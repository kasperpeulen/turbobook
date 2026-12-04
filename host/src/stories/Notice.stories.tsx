import preview from '../../.turbobook/preview';
import { Notice } from './Notice';

// What the accessibility check says about a story, and how a story has its say in it
// (`parameters.a11y`). `tools/a11y-check.ts` checks each of them.
const meta = preview.meta({
  title: 'Fixture/Notice',
  component: Notice,
});

/** Nothing wrong with it. */
export const Default = meta.story();

/** Wrong only once its play function has opened the details: the check comes after the play function. */
export const HardToRead = meta.story({
  args: { quiet: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Details' }));
  },
});

/** The same finding, in a story that says a finding is an error. */
export const HardToReadIsAnError = HardToRead.extend({
  tags: ['!test'],
  parameters: { a11y: { test: 'error' } },
});

/** The same story, not checked. */
export const NotChecked = HardToRead.extend({ parameters: { a11y: { test: 'off' } } });

/** The same story, with the one rule it fails switched off. */
export const ContrastNotAsked = HardToRead.extend({
  parameters: { a11y: { config: { rules: [{ id: 'color-contrast', enabled: false }] } } },
});

/** Text on a background that fades: whether it can be read cannot be decided by a rule. */
export const CannotBeDecided = HardToRead.extend({ args: { quiet: false, faded: true } });
