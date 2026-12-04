// The test of one story, in Vitest's own page. It runs the story as the story page does, by calling
// the story's own `run` (`src/preview/run.ts`): there is no second way a story runs. This page is
// the story's document and its host at once. It hears what the run reports, as the manager hears
// a frame, keeps the facts, and hands them to Node as the test's `meta`.
import { expect, inject, type TestContext } from 'vitest';
import { page, server } from 'vitest/browser';

import { hearAs, onProposal, startRun } from '../../src/preview/channel.ts';
import type { Story } from '../../src/preview/csf.ts';
import type { Running } from '../../src/preview/run.ts';
import { STYLE } from '../../src/preview/style.ts';
import { isUp, reports, type Up, type StoryId } from '../../src/shared/contracts.ts';
import type { Fact } from '../tests.ts';

/** What a test hands to Node about the story it ran, in the task's `meta`. */
export type Said = { storyId: StoryId; facts: Fact[] };
/** What a test file is told, through Vitest's `provide`. */
export type Told = {
  /** The platforms a picture of a story is made and compared on. None: no pictures. */
  pictures: string[];
  /** The stories whose run hands a picture of itself to Node (`reports.picture`), whatever the platform. */
  look?: StoryId[];
};
declare module 'vitest' {
  interface ProvidedContext {
    turbobook: Told;
  }
}

/** How long the last frame of a run may take. A page that gets no frame is not waited for. */
const FRAME_MS = 1_000;

/** What the page says, for the run that is listening. Set once for the document. */
let listening: ((message: Up) => void) | undefined;
/** The run under way, which a story that changes its own args asks to show them. */
let running: Running | undefined;
/**
 * One root for the document, as a story page has one: the stories of a file run one after another
 * in it, and the next one takes the last one's place, as in the manager's frame. Made with the story
 * page's own stylesheet and elements, which decide a story's place and so its height.
 */
let root: HTMLElement | undefined;

function document_() {
  if (root) return root;
  document.head.append(Object.assign(document.createElement('style'), { textContent: STYLE }));
  root = Object.assign(document.createElement('div'), { id: 'turbobook-root' });
  // The story page's own two elements, so what looks at the page (the accessibility check) finds the same document.
  document.body.append(
    root,
    Object.assign(document.createElement('pre'), { id: 'turbobook-error', hidden: true }),
  );
  hearAs((message) => listening?.(message));
  // A story that changes its own args is shown with them, as its host would answer it.
  onProposal((state) => running?.update(state));
  return root;
}

/** A frame of the page, or a second: what was just rendered has been laid out and painted. */
const painted = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, FRAME_MS);
  });

/**
 * Runs `story`, and fails the test when what it reports says it failed and it is a test. With
 * `screenshot`, its picture is compared with the one kept next to its file, on the platforms
 * pictures are made on.
 */
export async function runStory(
  story: Story,
  { id, name, test, screenshot }: { id: StoryId; name: string; test: boolean; screenshot: boolean },
  { task, signal }: TestContext,
) {
  const canvas = document_();
  // Every font the document declares is there before the story is shown. A font that may be left
  // out (`font-display: optional`) is otherwise there or not by chance, and so is how a picture of
  // the story draws its text.
  await Promise.all([...document.fonts].map((font) => font.load().catch(() => {})));
  const state = { storyId: id, args: {}, globals: {} };
  const run = startRun(state);
  const facts = new Map<string, Fact>();
  listening = (message) => {
    // Only this run's word: a late report of the story before is that story's.
    if (!isUp(message) || message.run !== run || message.storyId !== id) return;
    // A stream lives in the run's own host. A run that is kept is its facts.
    if (message.type === 'report' && message.mode === 'fact')
      facts.set(message.kind, { kind: message.kind, scope: message.scope, value: message.value });
  };
  running = story.run({ canvas, state, name, signal });
  await running.ended;
  // Also after a failure: what is on the page has the height a frame would get.
  if (running.mounted) {
    // A font is asked for when text that uses it is laid out: the page is laid out now, the fonts it
    // asked for come, and it is painted with them. The last height is of the story as it is seen.
    document.body.getBoundingClientRect();
    await Promise.race([document.fonts.ready, painted()]);
    await painted();
    running.measure();
  }
  // A picture someone asked for: of the story as its run left it, as a fact of the run.
  if (inject('turbobook')?.look?.includes(id)) {
    const picture = await page
      .screenshot({ element: document.body, save: false })
      .catch(() => undefined);
    if (picture)
      facts.set(reports.picture.kind, {
        kind: reports.picture.kind,
        scope: 'story',
        value: picture,
      });
  }
  (task.meta as { turbobook?: Said }).turbobook = { storyId: id, facts: [...facts.values()] };

  // A story that is not a test passes whatever it reported: what it reported is what was asked for.
  if (!test) return;
  // The run passed when no fact says `error`: the rule the server has for a story's status.
  const failed = [...facts.values()].find(
    (fact) => (fact.value as { status?: string } | null)?.status === 'error',
  );
  if (failed) {
    const { message, stack } = (failed.value as { error?: { message: string; stack?: string } })
      .error ?? { message: `${failed.kind} says it is an error.` };
    throw Object.assign(new Error(message), stack ? { stack } : {});
  }
  if (!screenshot || !inject('turbobook')?.pictures.includes(server.platform)) return;
  await expect(page.elementLocator(document.body)).toMatchScreenshot();
}
