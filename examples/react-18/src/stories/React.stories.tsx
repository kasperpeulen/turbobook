import { useState, version } from 'react';

import preview from '../../.turbobook/preview';

/** The version of the React that renders it, and a state of its own: a second React would fail at the hook. */
function Version() {
  const [clicks, setClicks] = useState(0);
  return (
    <button type="button" style={{ font: '14px system-ui' }} onClick={() => setClicks(clicks + 1)}>
      React {version}, clicked {clicks} times
    </button>
  );
}

const meta = preview.meta({ title: 'Fixture/React', component: Version });

/** The story page renders with this app's React 18, not with the manager's React 19. */
export const Version18 = meta.story({
  name: 'Version',
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button'));
    expect(canvas.getByRole('button')).toHaveTextContent(/^React 18\.\d+\.\d+, clicked 1 times$/);
  },
});
