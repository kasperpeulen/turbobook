import type { Renderer } from 'turbobook/vite';

// What a story of the whole app is given is the page it opens (`Page` in src/index.ts), and no
// component of the app: there is nothing to read from its source.
export default { component: async () => ({ description: '', props: [] }) } satisfies Renderer;
