import preview from '../../.turbobook/preview';
import { Counter } from './Counter';

// What a story can do besides render: play, fail, throw. Deep in the tree, and tagged.
const meta = preview.meta({
  title: 'Fixture/Deep/Deeper/Deepest/Counter',
  component: Counter,
  tags: ['stable'],
});

type PlayContext = {
  canvasElement: HTMLElement;
  userEvent?: { click(element: Element): Promise<void> };
};

/**
 * Clicks the button and reads what it then says. Plain DOM and `throw`, because that is what both
 * Storybooks have. Where the context brings `userEvent`, the click goes through it, so that it
 * shows as a step.
 */
const clickAndExpect =
  (expected: string) =>
  async ({ canvasElement, userEvent }: PlayContext) => {
    const button = canvasElement.querySelector('button')!;
    if (userEvent) await userEvent.click(button);
    else button.click();
    await new Promise((resolve) => setTimeout(resolve));
    if (button.textContent !== expected)
      throw new Error(
        `Expected the button to say "${expected}", but it says "${button.textContent}".`,
      );
  };

export const Default = meta.story();

export const PlayPasses = meta.story({
  play: clickAndExpect('Count: 1'),
});

export const PlayFails = meta.story({
  tags: ['experimental', '!test'],
  play: clickAndExpect('Count: 2'),
});

export const Throws = meta.story({
  tags: ['experimental', '!test'],
  render: () => {
    throw new Error('This story throws while it renders.');
  },
});
