// The test of one story, in Vitest's test page. It is a host of the story page, like the manager:
// it opens the page in a frame and hears what the page posts to its parent. It runs no story code
// and knows no kind of fact by name. It keeps what the page reports until the page says the run
// has had its last word, and hands that to Node as the test's `meta`.
import { expect, inject, test, type TestContext } from 'vitest';
import { commands, page, server } from 'vitest/browser';

import { isUp, storyPageUrl, type StoryId } from '../../src/shared/contracts.ts';
import type { Fact } from '../tests.ts';

/** What a test hands to Node about the story it ran, in the task's `meta`. */
export type Said = { storyId: StoryId; facts: Fact[] };
/** What a test file is told, through Vitest's `provide`. */
export type Told = {
  /** The origin of the story pages; empty for the server the test page itself came from. */
  origin: string;
  /** The base path the story pages are under, without a trailing slash. */
  base: string;
  /** The width a story is run at. */
  width: number;
  /** Which stories of which file to run, when the test file does not say it itself. */
  stories?: Record<string, { name: string; id: StoryId }[]>;
  /** The platforms a picture of a story is made and compared on. */
  pictures?: string[];
};

const told = () => inject('turbobook' as never) as Told;

/**
 * One frame for a test file. Its stories share a document, as the tests of one file share a page
 * in Vitest: the first loads the page, each next one arrives by a navigation, as in the manager.
 */
let frame: HTMLIFrameElement | undefined;

export async function runStory(storyId: StoryId, { task, onTestFinished }: TestContext, { screenshot = false } = {}) {
  const { origin, base, width } = told();
  const url = (origin || location.origin) + storyPageUrl(base, { storyId, args: {}, globals: {} });
  const facts = new Map<string, Fact>();
  const over = Promise.withResolvers<void>();
  const listener = (event: MessageEvent) => {
    const message = event.data;
    if (event.source !== frame?.contentWindow || !isUp(message) || message.storyId !== storyId) return;
    if (message.type === 'settled') return over.resolve();
    // A stream lives in the tab that runs the story. A run that is kept is its facts.
    if (message.type === 'report' && message.mode === 'fact') facts.set(message.kind, { kind: message.kind, scope: message.scope, value: message.value });
  };
  addEventListener('message', listener);
  onTestFinished(() => removeEventListener('message', listener));

  if (!frame) {
    frame = document.createElement('iframe');
    frame.style.cssText = `width:${width}px;height:800px;border:0;display:block`;
    frame.src = url;
    document.body.append(frame);
  } else if (origin && origin !== location.origin) {
    // A frame of another origin cannot be navigated in place from here: Node does it, through the browser.
    await (commands as unknown as { turbobookShow(url: string): Promise<void> }).turbobookShow(url);
  } else {
    const result = (frame.contentWindow as unknown as { navigation: { navigate(url: string, options: object): { committed: Promise<unknown>; finished: Promise<unknown> } } }).navigation.navigate(url, { history: 'replace', info: { turbobook: 2 } });
    result.committed.catch(() => {});
    result.finished.catch(() => {});
  }

  await over.promise;
  (task.meta as { turbobook?: Said }).turbobook = { storyId, facts: [...facts.values()] };
  // The run passed when no fact says `error`: the rule the server has for a story's status.
  const failed = [...facts.values()].find((fact) => (fact.value as { status?: string } | null)?.status === 'error');
  if (failed) {
    const { message, stack } = (failed.value as { error?: { message: string; stack?: string } }).error ?? { message: `${failed.kind} says it is an error.` };
    throw Object.assign(new Error(message), stack ? { stack } : {});
  }
  if (!screenshot || !told().pictures?.includes(server.platform)) return;
  // The picture is the story page itself as the run left it, against the picture kept next to the
  // story file. The frame keeps its size, because a page that is resized is no longer the page that
  // ran: a menu that play opened closes. Only a story taller than the frame gets a taller one.
  const height = (facts.get('core/height')?.value as { height?: number } | undefined)?.height ?? 0;
  frame.style.height = `${Math.max(height, 800)}px`;
  await expect(page.elementLocator(frame)).toMatchScreenshot();
}

/** A test file that holds no story code: its tests are the stories it was told to run. */
export function tests(file: string) {
  for (const story of told().stories?.[file] ?? []) test(story.name, (context) => runStory(story.id, context));
}
