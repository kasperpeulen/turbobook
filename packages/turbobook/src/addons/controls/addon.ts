import type { Addon } from 'turbobook/vite';

import api from './api.ts';

/** The Controls panel: an endpoint in Node, which reads the component's props from its types, and a panel under the story that reads it. */
export default function controls(): Addon {
  return {
    name: 'controls',
    manager: new URL('./manager.tsx', import.meta.url),
    api,
  };
}
