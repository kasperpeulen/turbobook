// The renderer of a whole app on TanStack Start and Cloudflare Workers. A story is a page of it:
//
//     export const Jobs = meta.story({ args: { url: '/jobs' } });
//
// `vitest-plugin-tanstack-cloudflare` does the work: `renderServer()` has the app's own Worker
// answer the request, in this tab, and the app's own browser code hydrates what it sent. So links,
// loaders, server functions, cookies and the database are the app's, and nothing is mocked. What a
// story starts from, it puts in the database in a `beforeEach`.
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
import 'virtual:turbobook/tanstack-cloudflare/setup';

/** The page a story opens. Its args, or what its `render` makes of them. `headers`: a `cookie` is how a story is logged in. */
export type Page = Pick<RenderServerOptions, 'url' | 'headers'>;

/** The page each story has open, as it was asked for. */
const opened = new WeakMap<StoryContext, string>();

const app: PreviewRenderer<Page> = {
  render: (args: Args) => args,
  async renderToCanvas(_canvas, context, story, onError) {
    const page = story(context)();
    const asked = JSON.stringify(page);
    // Shown again with another global, say a background: the page that is open stays as it is.
    if (opened.get(context) === asked) return;
    opened.set(context, asked);
    try {
      await renderServer({ ...page, ssr: true });
      // Where a play function looks: the page has a `<body>` of its own.
      context.canvasElement = document.body;
    } catch (error) {
      // Another page was asked for before this one was there.
      if ((error as Error).name === 'AbortError') return;
      await cleanup();
      onError(error as Error);
    }
  },
};

export const definePreview = (input: PreviewInput = {}): Preview =>
  define(app, {
    ...input,
    // Outside every other `beforeEach`: a story starts as a new visitor, and with the databases
    // empty. It ends with the page left and the databases as they were.
    addons: [
      {
        beforeEach: async () => {
          await newBrowserContext();
          return cleanup;
        },
      },
      ...(input.addons ?? []),
    ],
  });
