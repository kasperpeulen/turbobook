// The renderer of a whole app on TanStack Start and Cloudflare Workers. A story is a page of it:
//
//     export const Jobs = meta.story({ args: { url: '/jobs' } });
//
// `vitest-plugin-tanstack-cloudflare` does the work: `renderServer()` has the app's own Worker
// answer the request, in this tab, and the app's own browser code hydrates what it sent. So links,
// loaders, server functions, cookies and the database are the app's, and nothing is mocked. What a
// story starts from, it puts in the database in a `beforeEach`.
import { react } from '@turbobook/react';
import { isValidElement } from 'react';
import {
  definePreview as define,
  type Args,
  type Preview,
  type PreviewInput,
  type PreviewRenderer,
  type StoryContext,
} from 'turbobook/preview';
import {
  cleanup,
  newBrowserContext,
  renderServer,
  type RenderServerOptions,
} from 'vitest-plugin-tanstack-cloudflare/test';

/** The page a story opens. Its args, or what its `render` makes of them. `headers`: a `cookie` is how a story is logged in. */
export type Page = Pick<RenderServerOptions, 'url' | 'headers'>;

/** The stories whose page is open. */
const opened = new WeakSet<StoryContext>();

const app: PreviewRenderer<Page | Promise<Page>> = {
  startsOver: true,
  render: (args: Args) => args,
  async renderToCanvas(canvas, context, story, onError) {
    // Shown again with a global of a tool, say a background: the page that is open stays as it is.
    if (opened.has(context)) return;
    opened.add(context);
    const { abortSignal: signal } = context;
    // Another story takes its place while the page is still on its way: leaving it ends that.
    // That story leaves the page too, before it starts, and says what goes wrong then.
    const leave = () => void newBrowserContext().catch(() => {});
    try {
      const page = await story(context)();
      if (signal.aborted) return;
      // The author's own JSX on a docs page is no page of the app: it stands where a component would.
      if (isValidElement(page))
        return react.renderToCanvas(canvas, context, () => () => page, onError);
      signal.addEventListener('abort', leave, { once: true });
      const { response } = await renderServer({ ...page, ssr: true });
      // The app shows a page of its own then, which would pass for the story.
      if (response && response.status >= 500)
        throw new Error(`The app answered ${response.url} with status ${response.status}.`);
      // Where a play function looks: every page the app loads has a `<body>` of its own.
      Object.defineProperty(context, 'canvasElement', { get: () => document.body });
    } catch (error) {
      if (signal.aborted) return;
      await newBrowserContext();
      onError(error as Error);
    } finally {
      signal.removeEventListener('abort', leave);
    }
  },
};

export const definePreview = (input: PreviewInput = {}): Preview =>
  define(app, {
    ...input,
    // Before every other loader and `beforeEach`: a story starts as a new visitor, and with the
    // databases as they were, also after one whose loader failed. It ends the same way.
    addons: [
      {
        loaders: async () => {
          await cleanup();
          await newBrowserContext();
          return {};
        },
        beforeEach: () => cleanup,
      },
      ...(input.addons ?? []),
    ],
  });
