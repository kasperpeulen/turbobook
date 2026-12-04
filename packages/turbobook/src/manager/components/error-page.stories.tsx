import preview from '../../../.turbobook/preview.tsx';
import { Failed, Missing } from './error-page.tsx';

const meta = preview.meta({
  title: 'Shell/Error Page',
  component: Failed,
  parameters: { layout: 'fullscreen' },
  decorators: [(Story) => <div className="flex h-72 flex-col">{Story()}</div>],
});

/** A loader or a component threw. The error is the detail under a headline. */
export const AFailure = meta.story({
  args: {
    error: new Error(
      "Cannot read properties of undefined (reading 'rows')\n    at ControlsPanel (panel.tsx:21:38)",
    ),
    reset: () => {},
  },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('alert')).toHaveTextContent('This could not be shown');
  },
});

/** What the server says is not there is the headline, in its own words. */
export const NotThere = meta.story({
  render: () => (
    <Missing data={'There is no story "example-button--tertiary".'} isNotFound routeId="/" />
  ),
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('heading')).toHaveTextContent(
      'There is no story "example-button--tertiary".',
    );
  },
});

/** A page the router has no route for. */
export const NoSuchPage = meta.story({
  render: () => <Missing data={undefined} isNotFound routeId="/" />,
});
