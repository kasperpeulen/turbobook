import preview from '../../.storybook/preview';

import { Counter } from './Counter';

// What a story can do besides render: play, fail, throw. Deep in the tree, and tagged.
const meta = preview.meta({
  title: 'Fixture/Deep/Deeper/Deepest/Counter',
  component: Counter,
  tags: ['stable'],
});

/** Clicks the button and reads what it then says. Plain DOM, so both Storybooks can run it. */
const clickAndExpect = (expected: string) => async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const button = canvasElement.querySelector('button')!;
  button.click();
  await new Promise((resolve) => setTimeout(resolve));
  if (button.textContent !== expected) throw new Error(`Expected the button to say "${expected}", but it says "${button.textContent}".`);
};

export const Default = meta.story();

export const PlayPasses = meta.story({
  play: clickAndExpect('Count: 1'),
});

export const PlayFails = meta.story({
  tags: ['experimental'],
  play: clickAndExpect('Count: 2'),
});

export const Throws = meta.story({
  tags: ['experimental'],
  render: () => {
    throw new Error('This story throws while it renders.');
  },
});
