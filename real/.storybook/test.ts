// What `turbobook/test` is on this side. The import below has to be by name, from inside this package:
// Storybook swaps that exact specifier for the copy its own addons listen to, so a call to `fn()`
// shows up in the Actions panel.
import { fn } from 'storybook/test';

export { fn };
