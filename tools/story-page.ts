// Checks on the story page and its protocol.
// Usage: node tools/story-page.ts [base] [--static] [--browser chrome|firefox|webkit] [--only alone,play,manager,hot] [--no-navigation]
//   --no-navigation   takes the Navigation API away, to see what a browser without it gets: a fresh page for every change.
//
//   alone      the page as a host that is not the manager meets it (another tool that opens a
//              story page): opened as a top-level page, heard through a listener added before load,
//              and given its next state by navigating it.
//   play       a play function that is a test: what it asserts, its steps as a stream, `mount`,
//              `afterEach`, `waitFor` and `spyOn`, how a failure is reported and shown, the summary
//              a run ends with, the debugger's pause, and what a story that does none of this loads.
//   manager    the same page in the manager's frame: switching, running again, what a story asks
//              of its host, keys, failures, a flood of changes, a page that goes silent.
//   hot        dev only: edits to a story file, on screen and off, and to a component.
//
// It prints JSON. `problems` should be empty.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';

import {
  reports,
  storyPageUrl,
  type PageState,
  type Prepared,
  type RenderFact,
  type ServerReport,
  type Step,
  type TestFact,
  type TestRun,
} from '../packages/turbobook/src/shared/contracts.ts';
import { reportsOf, valuesOf, type Heard, type Notes, type Whole } from './heard.ts';
import { placeOf, project, PROJECT, projectFile } from './project.ts';

/** The summary of a test, as a check reads it. */
type Test = Omit<Whole<TestFact>, 'steps'> & { steps: Whole<Step>[] };
/** What this script keeps on a page: what the story page said, and a mark that a new document would not have. */
declare const window: Window & typeof globalThis & { __heard: Heard[]; __mark?: string };

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const isStatic = args.includes('--static');
const only = args.includes('--only')
  ? args[args.indexOf('--only') + 1].split(',')
  : ['alone', 'play', 'manager', 'hot'];
const noNavigation = args.includes('--no-navigation');
const browserName = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : 'chrome';

// Playwright starts Chrome with its protection against a flood of navigations switched off. A user's Chrome has it on.
const browser = await (browserName === 'firefox'
  ? firefox.launch()
  : browserName === 'webkit'
    ? webkit.launch()
    : chromium.launch({
        channel: 'chrome',
        ignoreDefaultArgs: ['--disable-ipc-flooding-protection'],
      }));
const out: Notes = {
  browser: `${browserName} ${browser.version()}${noNavigation ? ', Navigation API taken away' : ''}`,
  base,
};
const newContext = async (options: BrowserContextOptions) => {
  const context = await browser.newContext(options);
  if (noNavigation)
    await context.addInitScript(() =>
      Object.defineProperty(window, 'navigation', { value: undefined }),
    );
  return context;
};
const problems: string[] = [];
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (!ok) problems.push(detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`);
  return ok;
};
/** The contract's URL of a story page, without the origin. */
const pageUrl = (storyId: string, query: Partial<Pick<PageState, 'args' | 'globals'>> = {}) =>
  storyPageUrl(new URL(base).pathname.replace(/\/$/, ''), {
    storyId,
    args: {},
    globals: {},
    ...query,
  });
const origin = new URL(base).origin;
const settle = (page: Page, ms = 150) => page.waitForTimeout(ms);

// ───────────────────────────── alone ─────────────────────────────
if (only.includes('alone')) {
  const context = await newContext({ viewport: { width: 958, height: 800 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // What a host that is not the manager does: listen on the page itself, before it loads.
  await page.addInitScript(() => {
    window.__heard = [];
    window.addEventListener(
      'message',
      (event: MessageEvent<Heard | null>) =>
        event.data?.turbobook === 2 && window.__heard.push(event.data),
    );
  });
  const heard = () => page.evaluate(() => window.__heard);
  const phases = (messages: Heard[]) =>
    valuesOf(messages, reports.render).map((fact) => fact.phase);
  const mark = () => page.evaluate(() => (window.__mark = 'same document'));
  const sameDocument = () => page.evaluate(() => window.__mark === 'same document');
  /** As `showPage` in `src/shared/navigate.ts` does it. */
  const show = (url: string) =>
    page.evaluate(
      (url) =>
        void window.navigation
          .navigate(url, { history: 'replace', info: { turbobook: 2 } })
          .finished?.catch(() => {}),
      url,
    );
  const rerun = () =>
    page.evaluate(
      () => void window.navigation.reload({ info: { turbobook: 2 } }).finished?.catch(() => {}),
    );
  const greeting = () => page.locator('#turbobook-root p').first().innerText();
  const alone: Notes = (out.alone = {});

  // 1. A run, from its first report to its last.
  await page.goto(origin + pageUrl('fixture-greeting--played'));
  await page.waitForFunction(() =>
    window.__heard.some((message) => message.value?.phase === 'played'),
  );
  let messages = await heard();
  const prepared = valuesOf(messages, reports.prepared).at(0);
  const height = valuesOf(messages, reports.height).at(-1);
  alone.firstRun = {
    order: messages
      .filter((message) => message.type === 'report')
      .map((message) => (message.kind === 'core/render' ? message.value?.phase : message.kind)),
    envelope: (({ turbobook, doc, run, storyId }) => ({
      turbobook,
      doc: typeof doc,
      run,
      storyId,
    }))(messages[0]),
    prepared: prepared && {
      name: prepared.name,
      args: prepared.args,
      tested: prepared.tested,
      tags: prepared.tags,
      layout: prepared.parameters.layout,
    },
    height,
    shows: await greeting(),
    beforeEach: await page.evaluate(() => document.documentElement.dataset.before),
  };
  check(
    'first run: loading is the first message',
    messages[0]?.value?.phase === 'loading',
    messages[0],
  );
  check(
    'first run: phases',
    phases(messages).join() === 'loading,rendered,played',
    phases(messages),
  );
  check(
    'first run: prepared before rendered',
    alone.firstRun.order.indexOf('core/prepared') < alone.firstRun.order.indexOf('rendered'),
    alone.firstRun.order,
  );
  check(
    'first run: loader and play function ran',
    alone.firstRun.shows === 'Hello, Storybook!',
    alone.firstRun.shows,
  );
  check(
    'first run: the story reports its real args',
    prepared?.args.name === 'world' &&
      '$fn' in ((prepared?.args.onRename ?? {}) as object) &&
      prepared.tested === true,
    prepared?.args,
  );
  check('first run: height and width', height?.width === 958 && height.height > 50, height);

  if (await page.evaluate(() => Boolean(window.navigation))) {
    // 2. Another story, in place. The story before it is cleaned up.
    await mark();
    await show(pageUrl('fixture-greeting--default'));
    await page.waitForFunction(() =>
      window.__heard.some((message) => message.run === 2 && message.value?.phase === 'played'),
    );
    messages = await heard();
    alone.switch = {
      sameDocument: await sameDocument(),
      shows: await greeting(),
      cleanup: await page.evaluate(() => document.documentElement.dataset.before),
      url: await page.evaluate(() => location.pathname + location.search),
      run: messages.at(-1)!.run,
    };
    check(
      'switch: in place',
      alone.switch.sameDocument &&
        alone.switch.shows === 'Hi, world!' &&
        alone.switch.url === pageUrl('fixture-greeting--default'),
      alone.switch,
    );
    check(
      'switch: beforeEach cleanup ran',
      alone.switch.cleanup === 'cleaned up',
      alone.switch.cleanup,
    );
    check('switch: one document id', new Set(messages.map((message) => message.doc)).size === 1);

    // 3. Other args: shown again. Not a run, and what the component knows stays.
    await page.getByRole('button', { name: /Clicked/ }).click();
    await page.getByRole('button', { name: /Clicked/ }).click();
    const before = (await heard()).length;
    await show(pageUrl('fixture-greeting--default', { args: { name: 'Ada' } }));
    await page.locator('#turbobook-root').getByText('Hi, Ada!').waitFor();
    await settle(page);
    alone.args = {
      shows: await greeting(),
      state: await page.getByRole('button', { name: /Clicked/ }).innerText(),
      messages: (await heard()).slice(before).map((message) => message.kind ?? message.type),
      sameDocument: await sameDocument(),
    };
    // Two facts may change without a run: how tall the story is, and that what the accessibility check found is of the story as it was before.
    check(
      'args: state kept, no new run',
      alone.args.state === 'Clicked 2 times' &&
        alone.args.messages.every(
          (kind: string) => kind === 'core/height' || kind === 'a11y/result',
        ) &&
        alone.args.sameDocument,
      alone.args,
    );

    // 4. The same URL again is not a change.
    const quiet = (await heard()).length;
    await show(pageUrl('fixture-greeting--default', { args: { name: 'Ada' } }));
    await settle(page);
    check(
      'same URL again: nothing',
      (await heard()).length === quiet &&
        (await page.getByRole('button', { name: /Clicked/ }).innerText()) === 'Clicked 2 times',
    );

    // 5. Run again: explicit, in place, with a fresh component.
    const runBefore = (await heard()).at(-1)!.run;
    await rerun();
    await page.waitForFunction(
      (run) =>
        window.__heard.some(
          (message) => message.run === run + 1 && message.value?.phase === 'played',
        ),
      runBefore,
    );
    alone.rerun = {
      state: await page.getByRole('button', { name: /Clicked/ }).innerText(),
      shows: await greeting(),
      sameDocument: await sameDocument(),
    };
    check(
      'rerun: in place, fresh state, same args',
      alone.rerun.state === 'Clicked 0 times' &&
        alone.rerun.shows === 'Hi, Ada!' &&
        alone.rerun.sameDocument,
      alone.rerun,
    );

    // 6. Globals: from the URL, and a story's own on top.
    await show(pageUrl('fixture-greeting--default', { globals: { theme: 'dark' } }));
    await page.locator('[data-theme="dark"]').waitFor();
    await show(pageUrl('fixture-greeting--dark', { globals: { theme: 'light' } }));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.storyId === 'fixture-greeting--dark' && message.value?.phase === 'played',
      ),
    );
    alone.globals = {
      ownGlobalsWin: await page.locator('#turbobook-root [data-theme]').getAttribute('data-theme'),
      prepared: valuesOf(await heard(), reports.prepared).at(-1)!.globals,
    };
    check(
      'globals: a story own globals win',
      alone.globals.ownGlobalsWin === 'dark' && alone.globals.prepared.theme === 'dark',
      alone.globals,
    );

    // 7. What the story does with its own URL is its own business.
    const calm = (await heard()).filter((message) => message.kind === 'core/render').length;
    await page.evaluate(() => {
      history.replaceState(null, '', '?tab=2');
      history.pushState(null, '', '?tab=3');
      location.hash = 'section';
    });
    await settle(page);
    alone.ownNavigation = {
      url: await page.evaluate(() => location.search + location.hash),
      reran: (await heard()).filter((message) => message.kind === 'core/render').length !== calm,
      sameDocument: await sameDocument(),
    };
    check(
      'own navigation: left alone',
      !alone.ownNavigation.reran &&
        alone.ownNavigation.sameDocument &&
        alone.ownNavigation.url === '?tab=3#section',
      alone.ownNavigation,
    );

    // 8. A story that shares its document with nothing.
    await show(pageUrl('fixture-greeting--isolated'));
    await page.waitForFunction(
      () =>
        window.__mark === undefined &&
        window.__heard?.some((message) => message.value?.phase === 'played'),
    );
    await mark();
    await show(pageUrl('fixture-greeting--isolated', { args: { name: 'Grace' } }));
    await page.locator('#turbobook-root').getByText('Hi, Grace!').waitFor();
    const argsInPlace = await sameDocument();
    await show(pageUrl('fixture-greeting--default'));
    await page.waitForFunction(
      () =>
        window.__mark === undefined &&
        window.__heard?.some((message) => message.value?.phase === 'played'),
    );
    alone.isolated = {
      freshOnArrival: true,
      argsInPlace,
      freshOnLeaving: true,
      shows: await greeting(),
    };
    check('isolated: other args stay in place', argsInPlace);

    // 8b. A document holds the stories of one preview file. The manager's parts are made with
    // another one than the app's, which brings a stylesheet with a reset: a story of it gets a
    // new document, the next story of it stays there (also one of another package, which names
    // the same file by another path), and the way back is a new document without that reset.
    // Only the host has the manager's own stories, made with its second preview file.
    if (PROJECT === 'host') {
      const played = (storyId: string) =>
        page.waitForFunction(
          (storyId) =>
            window.__heard?.some(
              (message) => message.storyId === storyId && message.value?.phase === 'played',
            ),
          storyId,
        );
      const boxSizing = () => page.evaluate(() => getComputedStyle(document.body).boxSizing);
      await mark();
      await show(pageUrl('shell-tool--default'));
      await page.waitForFunction(() => window.__mark === undefined);
      await played('shell-tool--default');
      const reset = await boxSizing();
      await mark();
      await show(pageUrl('panels-actions--no-calls-yet'));
      await played('panels-actions--no-calls-yet');
      const stays = await sameDocument();
      await show(pageUrl('fixture-greeting--default'));
      await page.waitForFunction(() => window.__mark === undefined);
      await played('fixture-greeting--default');
      alone.previewFiles = {
        freshOnArrival: true,
        reset,
        stays,
        freshOnLeaving: true,
        without: await boxSizing(),
        shows: await greeting(),
      };
      check(
        'another preview file: its stories share a document, and an example comes back without its reset',
        reset === 'border-box' &&
          stays &&
          alone.previewFiles.without === 'content-box' &&
          alone.previewFiles.shows === 'Hi, world!',
        alone.previewFiles,
      );
    }

    // 9. A story that throws while it renders, and the next one after it.
    await mark();
    await show(pageUrl('fixture-greeting--throws'));
    await page.waitForFunction(() =>
      window.__heard.some((message) => message.value?.phase === 'failed'),
    );
    const failed = valuesOf(await heard(), reports.render).at(-1)!;
    alone.throws = {
      fact: { phase: failed.phase, status: failed.status, message: failed.error?.message },
      page: (await page.locator('#turbobook-error').innerText()).split('\n')[0],
      rootHidden: await page.locator('#turbobook-root').isHidden(),
    };
    check(
      'throws: failed, with status and message, shown on the page',
      failed.status === 'error' &&
        /throws while it renders/.test(failed.error?.message ?? '') &&
        /throws while it renders/.test(alone.throws.page) &&
        alone.throws.rootHidden,
      alone.throws,
    );
    await show(pageUrl('fixture-greeting--default'));
    await page.locator('#turbobook-root').getByText('Hi, world!').waitFor();
    check(
      'throws: the next story shows, in place',
      (await page.locator('#turbobook-error').isHidden()) && (await sameDocument()),
    );

    // 10. A play function that fails: the story stays.
    await show(pageUrl('fixture-greeting--fails-in-play'));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.storyId === 'fixture-greeting--fails-in-play' &&
          message.value?.phase === 'failed',
      ),
    );
    messages = (await heard()).filter(
      (message) => message.storyId === 'fixture-greeting--fails-in-play',
    );
    alone.failsInPlay = {
      phases: phases(messages),
      storyStays: await page.locator('#turbobook-root p').first().isVisible(),
    };
    check(
      'play fails: rendered, then failed, story stays',
      alone.failsInPlay.phases.join() === 'loading,rendered,failed' && alone.failsInPlay.storyStays,
      alone.failsInPlay,
    );

    // 11. A play function that goes on: stopped when the story changes.
    await show(pageUrl('fixture-greeting--plays-on'));
    await page.getByRole('button', { name: /Clicked [3-9]/ }).waitFor();
    await show(pageUrl('fixture-greeting--default'));
    await page.waitForFunction(
      () =>
        window.__heard.some(
          (message) =>
            message.storyId === 'fixture-greeting--default' &&
            message.run > 1 &&
            message.value?.phase === 'played',
        ) && document.querySelector('p')!.textContent === 'Hi, world!',
    );
    await settle(page, 300);
    alone.playsOn = {
      sameDocument: await sameDocument(),
      nextStoryUntouched: await page.getByRole('button', { name: /Clicked/ }).innerText(),
    };
    check(
      'play goes on: stopped in place, next story untouched',
      alone.playsOn.sameDocument && alone.playsOn.nextStoryUntouched === 'Clicked 0 times',
      alone.playsOn,
    );

    // 12. A play function that does not stop when told to: the next story gets a fresh document.
    await show(pageUrl('fixture-greeting--stops-late'));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.storyId === 'fixture-greeting--stops-late' && message.value?.phase === 'rendered',
      ),
    );
    await show(pageUrl('fixture-greeting--default'));
    await page.waitForFunction(
      () =>
        window.__mark === undefined &&
        window.__heard?.some((message) => message.value?.phase === 'played'),
    );
    alone.stopsLate = { freshDocument: true, shows: await greeting() };

    // 13. Without a host, a story that asks for another state navigates itself. A story never asks
    // for its own args: typing in its input is the component's own state, and the URL stays.
    await show(pageUrl('fixture-greeting--default'));
    await page.getByLabel('Name').waitFor();
    await mark();
    await page.getByLabel('Name').fill('Linus');
    await page.getByText('Hi, Linus!').waitFor();
    alone.ownState = {
      url: decodeURIComponent(await page.evaluate(() => location.search)),
      asked: (await heard()).filter((message) => message.type === 'show').length,
      sameDocument: await sameDocument(),
    };
    check(
      'own state: typing asks nothing of the host',
      alone.ownState.sameDocument && alone.ownState.url === '',
      alone.ownState,
    );
    // What a story does to its own query and hash, a listener of the story hears.
    alone.ownNavigations = await page.evaluate(async () => {
      const heard: string[] = [];
      const listener = (event: NavigateEvent) => {
        const { search, hash } = new URL(event.destination.url);
        heard.push(search + hash);
        // A link of a story with a router: without this the browser would load the page again.
        if (search === '?page=3') event.intercept();
      };
      window.navigation.addEventListener('navigate', listener);
      history.pushState(null, '', '?tab=2');
      location.hash = 'there';
      await window.navigation.back().finished;
      await window.navigation.forward().finished;
      const link = Object.assign(document.createElement('a'), { href: '?page=3' });
      document.body.append(link);
      link.click();
      link.remove();
      await window.navigation.transition?.finished;
      window.navigation.removeEventListener('navigate', listener);
      return heard;
    });
    check(
      'own state: a listener of the story hears its own navigations',
      String(alone.ownNavigations) === '?tab=2,?tab=2#there,?tab=2,?tab=2#there,?page=3',
      alone.ownNavigations,
    );
    await show(pageUrl('fixture-greeting--links-to-another'));
    await page.getByRole('button', { name: 'Show the played story' }).click();
    await page.getByText('Hello, Storybook!').waitFor();
    alone.link = {
      url: await page.evaluate(() => location.pathname),
      sameDocument: await sameDocument(),
    };
    check(
      'link: another story, in place',
      alone.link.sameDocument && alone.link.url === pageUrl('fixture-greeting--played'),
      alone.link,
    );

    // 14. Keys: what the story does not use goes up. What is typed in a field does not.
    await show(pageUrl('fixture-greeting--default'));
    await page.locator('#turbobook-root').getByText('Hi, world!').waitFor();
    await page.locator('body').press('f');
    await page.getByLabel('Name').press('g');
    await settle(page);
    alone.keys = (await heard())
      .filter((message) => message.type === 'key')
      .map((message) => message.key!.key);
    check('keys: only outside a field', alone.keys.join() === 'f', alone.keys);

    // 16. A render in place that throws, after the run was played: it fails then, and the next good state runs it again.
    await show(pageUrl('fixture-greeting--default', { args: { name: { not: 'text' } } }));
    await page.waitForFunction(() => window.__heard.at(-1)?.value?.phase === 'failed');
    const thrown = {
      shown: await page.locator('#turbobook-error').isVisible(),
      message: (await heard()).at(-1)!.value!.error!.message.slice(0, 60),
    };
    await show(pageUrl('fixture-greeting--default', { args: { name: 'Ada' } }));
    await page.locator('#turbobook-root').getByText('Hi, Ada!').waitFor();
    alone.throwsInPlace = {
      ...thrown,
      recovered: await page.locator('#turbobook-error').isHidden(),
      sameDocument: await sameDocument(),
    };
    check(
      'throws in place: reported, shown, and gone with the next state',
      thrown.shown && alone.throwsInPlace.recovered && alone.throwsInPlace.sameDocument,
      alone.throwsInPlace,
    );

    // 17. A play function that failed left its story on the page: other args show it again, they do not run it again.
    await show(pageUrl('fixture-greeting--fails-in-play'));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.storyId === 'fixture-greeting--fails-in-play' &&
          message.value?.phase === 'failed' &&
          message.run === window.__heard.at(-1)!.run,
      ),
    );
    await page.getByRole('button', { name: /Clicked/ }).click();
    const runsBefore = (await heard()).at(-1)!.run;
    await show(pageUrl('fixture-greeting--fails-in-play', { args: { name: 'Grace' } }));
    await page.locator('#turbobook-root').getByText('Hi, Grace!').waitFor();
    alone.afterPlayFailed = {
      state: await page.getByRole('button', { name: /Clicked/ }).innerText(),
      newRuns: (await heard()).at(-1)!.run - runsBefore,
    };
    check(
      'play failed: other args do not run the story again',
      alone.afterPlayFailed.state === 'Clicked 1 times' && alone.afterPlayFailed.newRuns === 0,
      alone.afterPlayFailed,
    );

    // 18. A story that is slow to arrive: the one on the page takes no input meanwhile, and going on to
    // a third story does not wait for the slow one, or load a page.
    await show(pageUrl('fixture-greeting--default'));
    await page.locator('#turbobook-root').getByText('Hi, world!').waitFor();
    await page.route('**/fixture-greeting--sized/entry.js*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    });
    await show(pageUrl('fixture-greeting--sized'));
    await settle(page, 50);
    const inert = await page.evaluate(() => document.getElementById('turbobook-root')!.inert);
    await show(pageUrl('fixture-greeting--dark'));
    await page.locator('[data-theme="dark"]').waitFor();
    alone.slowStory = {
      leavingStoryTakesNoInput: inert,
      wentOnInPlace: await sameDocument(),
      inputAgain: !(await page.evaluate(() => document.getElementById('turbobook-root')!.inert)),
    };
    check(
      'slow story: the leaving one is inert, and the next switch stays in place',
      inert && alone.slowStory.wentOnInPlace && alone.slowStory.inputAgain,
      alone.slowStory,
    );
    await page.unroute('**/fixture-greeting--sized/entry.js*');

    // 19. Without a host a link made an entry in the page's own history: Back shows the story before.
    await show(pageUrl('fixture-greeting--links-to-another'));
    await page.getByRole('button', { name: 'Show the played story' }).click();
    await page.getByText('Hello, Storybook!').waitFor();
    await page.goBack();
    await page.getByRole('button', { name: 'Show the played story' }).waitFor();
    alone.back = {
      url: await page.evaluate(() => location.pathname),
      sameDocument: await sameDocument(),
    };
    check(
      'alone: Back shows the story before',
      alone.back.url === pageUrl('fixture-greeting--links-to-another'),
      alone.back,
    );

    // 15. A story that is not there, in place: the run fails and says so.
    await show(pageUrl('fixture-greeting--not-there'));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.storyId === 'fixture-greeting--not-there' && message.value?.phase === 'failed',
      ),
    );
    alone.notThere = {
      message: valuesOf(await heard(), reports.render)
        .at(-1)!
        .error!.message.slice(0, 160),
      sameDocument: await sameDocument(),
    };
  } else {
    alone.note = 'This browser has no Navigation API: every change of state is a fresh document.';
  }

  // A fresh page for a story that is not there.
  const missing = await page.goto(origin + pageUrl('fixture-greeting--not-there'));
  alone.missingPage = missing!.status();
  check('missing story: 404', missing!.status() === 404);
  alone.uncaught = errors;
  await context.close();
}

// ───────────────────────────── play functions that test ─────────────────────────────
if (only.includes('play')) {
  const context = await newContext({ viewport: { width: 958, height: 600 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__heard = [];
    window.addEventListener(
      'message',
      (event: MessageEvent<Heard | null>) =>
        event.data?.turbobook === 2 && window.__heard.push(event.data),
    );
  });
  const play: Notes = (out.play = {});
  const ended = () =>
    window.__heard.some(
      (message) => message.value?.phase === 'played' || message.value?.phase === 'failed',
    );
  /** A fresh page for a story, opened alone. Resolves to what the run said. */
  const run = async (storyId: string, query?: Record<string, unknown>) => {
    await page.goto(origin + pageUrl(storyId, query));
    await page.waitForFunction(ended);
    await settle(page);
    const messages = await page.evaluate(() => window.__heard);
    // What a panel does with the stream: one step per id, the later entry on top of the earlier.
    const steps: Record<number, Whole<Step>> = {};
    for (const value of valuesOf(messages, reports.steps))
      steps[value.id] = { ...steps[value.id], ...value } as Whole<Step>;
    return {
      messages,
      steps: Object.values(steps),
      entries: reportsOf(messages, reports.steps),
      render: valuesOf(messages, reports.render).at(-1) as Whole<RenderFact>,
      tests: messages.filter((message) => message.kind === reports.test.kind) as (Omit<
        Heard,
        'value'
      > & { value: Test })[],
      prepared: valuesOf(messages, reports.prepared)[0] as Whole<Prepared>,
    };
  };
  /** The summary of a run: one fact, said after the last step and before the run's last word, with the steps of the stream. */
  const summed = (ran: Awaited<ReturnType<typeof run>>) => {
    const at = (find: (message: Heard) => boolean) => ran.messages.findLastIndex(find);
    return (
      ran.tests.length === 1 &&
      at((message) => message.kind === 'core/steps') <
        at((message) => message.kind === 'core/test') &&
      at((message) => message.kind === 'core/test') <
        at((message) => message.kind === 'core/render') &&
      JSON.stringify(ran.tests[0].value.steps) === JSON.stringify(ran.steps) &&
      ran.tests[0].value.count === ran.steps.length &&
      ran.tests[0].mode === 'fact'
    );
  };
  const named = (steps: Whole<Step>[]) =>
    steps.map(
      (step) =>
        `${step.parent ? `${step.parent}>` : ''}${step.name}${step.name === 'step' ? `(${typeof step.args[0] === 'string' ? step.args[0] : JSON.stringify(step.args[0])})` : ''}`,
    );
  /** Where a piece of text is in a file of the project, as a stack would say it: line and column from 1. */
  const position = (file: string, text: string, offset = 0) => {
    const source = readFileSync(path.join(project, file), 'utf8');
    const before = source.slice(0, source.indexOf(text) + offset).split('\n');
    return {
      file: placeOf(file, !isStatic),
      line: before.length,
      column: before.at(-1)!.length + 1,
    };
  };
  const stories = projectFile('src/stories/Subscribe.stories');

  // 1. A play function that passes: named steps, one inside another, assertions on the page and on a spy.
  let ran = await run('fixture-subscribe--subscribes');
  play.passes = {
    phase: ran.render.phase,
    steps: named(ran.steps),
    statuses: [...new Set(ran.steps.map((step) => step.status))],
    typed: ran.steps[2],
    asserted: ran.steps[9],
  };
  check(
    'passes: played',
    ran.render.phase === 'played' && ran.render.status === undefined,
    ran.render,
  );
  check(
    'passes: every call is a step, in order, inside the step it happened in',
    named(ran.steps).join() ===
      'step(Fill in the form),1>canvas.getByLabelText,1>userEvent.type,1>step(Send it),4>canvas.getByRole,4>userEvent.click,step(The form says thanks),7>canvas.findByRole,7>expect.toHaveTextContent,7>expect.toHaveBeenCalledWith,7>canvas.queryByRole,7>expect.not.toBeInTheDocument,afterEach,13>canvas.queryAllByRole,13>canvas.queryAllByRole,13>expect.toBeLessThanOrEqual',
    named(ran.steps),
  );
  check(
    'passes: every step passed, and says how long it took',
    ran.steps.every((step) => step.status === 'passed' && typeof step.ms === 'number'),
    ran.steps,
  );
  check(
    'passes: a step says that it started before it says how it ended',
    ran.entries.length === ran.steps.length * 2 &&
      ran.steps.every(
        (step) =>
          ran.entries.find((entry) => entry.value.id === step.id)!.value.status === 'running',
      ),
  );
  check(
    'passes: a stream, in the envelope of the run',
    ran.entries.every(
      (entry) =>
        entry.mode === 'stream' &&
        entry.run === 1 &&
        entry.storyId === 'fixture-subscribe--subscribes',
    ),
  );
  check(
    'passes: an element and a spy cross as markers',
    (ran.steps[2].args[0] as { $element?: string }).$element === 'input' &&
      ran.steps[2].args[1] === 'ada@example.com' &&
      '$element' in (ran.steps[8].subject as object) &&
      '$fn' in (ran.steps[9].subject as object),
    [ran.steps[2], ran.steps[8], ran.steps[9]],
  );
  play.passes.canWait = [
    ...new Set(ran.steps.filter((step) => step.waits).map((step) => step.name)),
  ];
  check(
    'passes: a step says whether the debugger can hold before it',
    play.passes.canWait.join() ===
      'step,userEvent.type,userEvent.click,canvas.findByRole,afterEach' &&
      ran.steps.every((step) => step.waits === true || !('waits' in step)),
    play.passes.canWait,
  );
  check(
    'passes: the group took as long as what is in it',
    ran.steps[6].ms >= ran.steps[7].ms && ran.steps[7].ms >= 100,
    [ran.steps[6].ms, ran.steps[7].ms],
  );
  play.passes.summary = ran.tests.map(({ value }) => ({
    status: value.status,
    count: value.count,
  }));
  const passedSteps = ran.steps;
  check(
    'passes: the run ends with a summary: success, and every step',
    summed(ran) &&
      ran.tests[0].value.status === 'success' &&
      ran.tests[0].value.count === 16 &&
      ran.prepared.tested === true,
    play.passes.summary,
  );

  // 2. An assertion that fails: a failed run, with a message a person can read and the place in the story file.
  ran = await run('fixture-subscribe--fails-an-assertion');
  const failedStep = ran.steps.find((step) => step.status === 'failed');
  const expectedAt = position(stories, ".toHaveTextContent('Thanks!')", 1);
  play.fails = {
    fact: { ...ran.render, error: { message: ran.render.error.message, at: ran.render.error.at } },
    step: failedStep && { id: failedStep.id, name: failedStep.name, at: failedStep.error.at },
    expectedAt,
    after: named(ran.steps.filter((step) => failedStep !== undefined && step.id > failedStep.id)),
    page: await page
      .locator('#turbobook-error')
      .innerText()
      .then((text) => text.split('\n\n').slice(0, 3).join(' | ')),
    storyStays: await page.getByRole('alert').isVisible(),
  };
  check(
    'fails: the run failed, during play, with status error',
    ran.render.phase === 'failed' && ran.render.status === 'error' && ran.render.during === 'play',
    ran.render,
  );
  check(
    'fails: a message a person can read',
    ran.render.error.message ===
      'expect(element).toHaveTextContent()\n\nExpected element to have text content:\n  Thanks!\nReceived:\n  Enter an email address.',
    ran.render.error.message,
  );
  check(
    'fails: where in the story file',
    JSON.stringify(ran.render.error.at) === JSON.stringify(expectedAt),
    [ran.render.error.at, expectedAt],
  );
  check(
    'fails: the step that failed says the same',
    failedStep?.name === 'expect.toHaveTextContent' &&
      JSON.stringify(failedStep.error) === JSON.stringify(ran.render.error) &&
      ran.steps.filter((step) => step.status === 'failed').length === 1,
    failedStep,
  );
  check(
    'fails: the step is reported before the run',
    ran.messages.findLastIndex(
      (message) => message.kind === 'core/steps' && message.value?.status === 'failed',
    ) < ran.messages.findLastIndex((message) => message.kind === 'core/render'),
  );
  check(
    'fails: afterEach still ran, as a group of its own',
    play.fails.after.join() ===
      'afterEach,8>canvas.queryAllByRole,8>canvas.queryAllByRole,8>expect.toBeLessThanOrEqual',
    play.fails.after,
  );
  check(
    'fails: the step says how long it took, not how long its place took to find',
    (failedStep?.ms ?? Infinity) < 50,
    failedStep?.ms,
  );
  play.fails.summary = ran.tests.map(({ value }) => ({
    status: value.status,
    count: value.count,
    failed: value.steps.filter((step) => step.status === 'failed').map((step) => step.name),
  }));
  check(
    'fails: the summary says error, and has the step that failed with what it said',
    summed(ran) &&
      ran.tests[0].value.status === 'error' &&
      JSON.stringify(ran.tests[0].value.steps.find((step) => step.status === 'failed')?.error) ===
        JSON.stringify(ran.render.error),
    play.fails.summary,
  );
  check(
    'fails: the story stays, and the page says why under it',
    play.fails.storyStays &&
      /^expect\(element\)\.toHaveTextContent\(\) \| Expected element .* \| at \S+:\d+:\d+$/s.test(
        play.fails.page,
      ) &&
      play.fails.page.includes(` | at ${placeOf(stories, !isStatic)}:`),
    play.fails.page,
  );
  await page
    .screenshot({
      path: process.env.SHOTS ? `${process.env.SHOTS}/play-fails-alone.png` : undefined,
    })
    .catch(() => {});

  // 3. A play function that shows the story itself, after it has done something first.
  ran = await run('fixture-subscribe--mounts-itself');
  play.mounts = {
    phases: valuesOf(ran.messages, reports.render).map((fact) => fact.phase),
    steps: named(ran.steps),
    statuses: ran.steps.map((step) => step.status),
    shows: await page.getByLabel('Email').inputValue(),
  };
  check(
    'mount: the story opened with what the play function saved first',
    play.mounts.shows === 'grace@example.com' &&
      play.mounts.steps[0] === 'mount' &&
      play.mounts.steps[2] === 'expect.toHaveValue' &&
      play.mounts.statuses.every((status: string) => status === 'passed'),
    play.mounts,
  );
  check(
    'mount: the same phases as any run',
    play.mounts.phases.join() === 'loading,rendered,played',
    play.mounts.phases,
  );
  check(
    'mount: rendered is said inside the mount step',
    ran.messages.findIndex((message) => message.value?.phase === 'rendered') >
      ran.messages.findIndex((message) => message.kind === 'core/steps'),
  );

  // 4. The project's beforeEach: what a story saved is gone for the next one, also in a page of its own.
  ran = await run('fixture-subscribe--default');
  play.clean = {
    draft: await page.getByLabel('Email').inputValue(),
    steps: named(ran.steps),
    phase: ran.render.phase,
  };
  check(
    'beforeEach of the project: the next story starts without the draft',
    play.clean.draft === '',
    play.clean,
  );
  check(
    'afterEach of the meta runs for a story without a play function',
    play.clean.phase === 'played' &&
      play.clean.steps.join() ===
        'afterEach,1>canvas.queryAllByRole,1>canvas.queryAllByRole,1>expect.toBeLessThanOrEqual',
    play.clean,
  );
  check(
    'a story with only an afterEach that takes a tool has a test, and a summary of it',
    ran.prepared.tested === true &&
      summed(ran) &&
      ran.tests[0].value.status === 'success' &&
      ran.tests[0].value.count === 4,
    ran.tests,
  );

  // 4b. A story without a test says no steps and no summary. A play function that uses no tool is a test with no steps.
  ran = await run('fixture-greeting--default');
  play.untested = {
    tested: ran.prepared.tested,
    steps: ran.steps.length,
    summaries: ran.tests.length,
    phase: ran.render.phase,
  };
  check(
    'a story without a test: no steps, no summary',
    play.untested.tested === false &&
      play.untested.steps === 0 &&
      play.untested.summaries === 0 &&
      play.untested.phase === 'played',
    play.untested,
  );
  ran = await run('example-page--logged-in');
  play.noSteps = { tested: ran.prepared.tested, summary: ran.tests.map(({ value }) => value) };
  check(
    'a play function that uses no tool: a test that passed, with no steps',
    play.noSteps.tested === true &&
      JSON.stringify(play.noSteps.summary) === '[{"status":"success","count":0,"steps":[]}]',
    play.noSteps,
  );

  // 5. An afterEach that fails is a failed run too. Its play function made a `userEvent` of its own, whose steps are reported like any.
  ran = await run('fixture-subscribe--fails-afterwards');
  play.failsAfterwards = {
    phase: ran.render.phase,
    during: ran.render.during,
    message: ran.render.error?.message,
    at: ran.render.error?.at,
    expectedAt: position(stories, '.toBeLessThanOrEqual(1)', 1),
    steps: named(ran.steps),
    failed: ran.steps.filter((step) => step.status === 'failed').map((step) => step.name),
  };
  check(
    'afterEach fails: a failed run, with the place of the hook',
    ran.render.phase === 'failed' &&
      ran.render.during === 'play' &&
      ran.render.error.message === 'expected 2 to be less than or equal to 1' &&
      JSON.stringify(ran.render.error.at) === JSON.stringify(play.failsAfterwards.expectedAt),
    play.failsAfterwards,
  );
  check(
    'afterEach fails: the assertion and the group it is in',
    play.failsAfterwards.failed.join() === 'afterEach,expect.toBeLessThanOrEqual',
    play.failsAfterwards.failed,
  );
  check(
    'a userEvent made with setup reports its steps',
    play.failsAfterwards.steps.slice(0, 2).join() === 'canvas.getByRole,userEvent.click',
    play.failsAfterwards.steps,
  );

  // 5b. An assertion that compares two values says both in full.
  ran = await run('fixture-subscribe--fails-with-diff');
  play.diff = ran.render.error.message;
  check(
    'a comparison that fails says both values, as a diff',
    /^expected \{ email: 'ada@example\.com', …\(2\) \} to deeply equal .*\n\n- Expected\n\+ Received\n\n {2}\{\n {4}"button": "Subscribe",\n- {3}"email": "grace@example\.com",/.test(
      play.diff,
    ) && !play.diff.includes('\u001b'),
    play.diff,
  );

  // 5c. `waitFor` and `spyOn` are steps like the others. What a `waitFor` tries again and again is not.
  ran = await run('fixture-subscribe--waits-and-spies');
  play.waits = {
    phase: ran.render.phase,
    steps: named(ran.steps),
    spied: ran.steps[0],
    waited: ran.steps[6],
    stillSpied: await page.evaluate(
      () => !String(Storage.prototype.setItem).includes('[native code]'),
    ),
  };
  check(
    'waitFor and spyOn: each is one step, among the others',
    play.waits.phase === 'played' &&
      play.waits.steps.join() ===
        'spyOn,canvas.getByLabelText,userEvent.type,expect.toHaveBeenLastCalledWith,canvas.getByRole,userEvent.click,waitFor,afterEach,8>canvas.queryAllByRole,8>canvas.queryAllByRole,8>expect.toBeLessThanOrEqual' &&
      summed(ran),
    play.waits,
  );
  check(
    'spyOn: what is spied on is named, and stays spied on while the story is there',
    JSON.stringify(play.waits.spied.args) === '[{"$instance":"Storage"},"setItem"]' &&
      play.waits.spied.status === 'passed' &&
      play.waits.stillSpied,
    play.waits,
  );
  check(
    'the debugger can hold before a waitFor, and not before a spyOn',
    play.waits.waited.waits === true && !('waits' in play.waits.spied),
    play.waits,
  );
  check(
    'waitFor: it took as long as the answer',
    play.waits.waited.status === 'passed' &&
      play.waits.waited.ms >= 100 &&
      play.waits.waited.ms < 600,
    play.waits.waited,
  );
  ran = await run('fixture-subscribe--fails-waiting');
  const waited = ran.steps.find((step) => step.name === 'waitFor');
  play.failsWaiting = {
    during: ran.render.during,
    step: waited && {
      status: waited.status,
      ms: waited.ms,
      args: waited.args,
      message: waited.error?.message,
      at: waited.error?.at,
    },
    expectedAt: position(stories, "waitFor(() => expect(canvas.getByRole('alert'))"),
    steps: named(ran.steps),
  };
  check(
    'waitFor fails: when its time is up, with what its callback last said and the place of the waitFor',
    ran.render.during === 'play' &&
      waited?.status === 'failed' &&
      waited.ms >= 300 &&
      waited.ms < 600 &&
      waited.error.message ===
        'expect(element).toHaveTextContent()\n\nExpected element to have text content:\n  Thanks!\nReceived:\n  Enter an email address.' &&
      waited.error.at?.file === play.failsWaiting.expectedAt.file &&
      waited.error.at?.line === play.failsWaiting.expectedAt.line &&
      JSON.stringify(waited.error) === JSON.stringify(ran.render.error),
    play.failsWaiting,
  );
  check(
    'waitFor: the arguments of the call, its callback first',
    JSON.stringify(waited?.args) === '[{"$fn":"anonymous"},{"timeout":300}]',
    waited?.args,
  );
  check(
    'waitFor fails: no try of its callback is a step',
    play.failsWaiting.steps.join() ===
      'canvas.getByRole,userEvent.click,waitFor,afterEach,4>canvas.queryAllByRole,4>canvas.queryAllByRole,4>expect.toBeLessThanOrEqual',
    play.failsWaiting.steps,
  );

  // 5d. A `waitFor` that gives up on a callback which is still waiting: what the play function does next is reported like the rest.
  ran = await run('fixture-subscribe--gives-up-waiting');
  play.givesUp = {
    phase: ran.render.phase,
    steps: ran.steps.map((step) => `${step.name} ${step.status}`),
    summary: ran.tests[0]?.value.status,
  };
  check(
    'waitFor gives up on a callback that is still waiting: the steps after it are all there',
    play.givesUp.phase === 'played' &&
      play.givesUp.steps.join() ===
        'waitFor failed,expect.rejects.toThrow passed,canvas.getByLabelText passed,userEvent.type passed,canvas.getByRole passed,userEvent.click passed,canvas.findByRole passed,expect.toHaveTextContent passed,afterEach passed,canvas.queryAllByRole passed,canvas.queryAllByRole passed,expect.toBeLessThanOrEqual passed' &&
      summed(ran) &&
      play.givesUp.summary === 'success',
    play.givesUp,
  );

  // 6. A play function that throws by itself, and a query that finds nothing.
  ran = await run('fixture-deep-deeper-deepest-counter--play-fails');
  play.throws = {
    during: ran.render.during,
    message: ran.render.error.message,
    at: ran.render.error.at,
    expectedAt: position(projectFile('src/stories/Counter.stories'), 'throw new Error('),
    failedSteps: ran.steps.filter((step) => step.status === 'failed').length,
  };
  // The line of the throw. Its column is where the engine made the error: at `new` as written, at `Error` once a build has minified `new` away.
  check(
    'play throws: failed during play, no step failed, and the line of the throw',
    ran.render.during === 'play' &&
      play.throws.failedSteps === 0 &&
      play.throws.at?.file === play.throws.expectedAt.file &&
      play.throws.at.line === play.throws.expectedAt.line,
    play.throws,
  );
  ran = await run('fixture-greeting--fails-in-play');
  play.queryFails = {
    step: named(ran.steps),
    status: ran.steps[0].status,
    message: ran.render.error.message.split('\n')[0],
    at: ran.render.error.at,
  };
  check(
    'a query that finds nothing is the step that failed',
    ran.steps[0].name === 'canvas.getByRole' &&
      ran.steps[0].status === 'failed' &&
      /Unable to find an accessible element with the role "button"/.test(play.queryFails.message) &&
      ran.render.error.at?.file === placeOf(projectFile('src/stories/Greeting.stories'), !isStatic),
    play.queryFails,
  );

  // 6b. A story that plays is shown without waiting for what it plays with.
  const tools = /\/(play-[\w-]+\.js|preview\/play\.ts)/;
  await page.route(tools, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  ran = await run('fixture-subscribe--subscribes');
  play.shownFirst = {
    renderedMs: ran.messages.find((message) => message.value?.phase === 'rendered')!.value!.ms,
    playedMs: ran.render.ms,
  };
  check(
    'a story that plays is shown before its tools have arrived',
    play.shownFirst.renderedMs < 700 && play.shownFirst.playedMs >= 1000,
    play.shownFirst,
  );
  await page.unroute(tools);

  // 6c. Something nobody caught while a play function runs: the story failed, not its test, and the play function stops there.
  await page.goto(origin + pageUrl('fixture-greeting--plays-on'));
  await page.getByRole('button', { name: /Clicked [3-9]/ }).waitFor();
  await page.evaluate(
    () =>
      void setTimeout(() => {
        throw new Error('Nobody caught this.');
      }),
  );
  await page.waitForFunction(ended);
  await settle(page, 400);
  play.uncaught = await page.evaluate(() => {
    const failed = window.__heard.findIndex((message) => message.value?.phase === 'failed');
    const summary = window.__heard[failed - 1];
    return {
      fact: (({ phase, during, error }) => ({
        phase,
        during: during ?? null,
        message: error!.message,
      }))(window.__heard[failed].value!),
      saidAfterwards: window.__heard.slice(failed + 1).map((message) => message.kind),
      storyStays: !document.getElementById('turbobook-root')!.hidden,
      // The test was under way: it says what it had got to, right before the run says that it failed.
      summary: summary.kind === 'core/test' && {
        status: summary.value!.status,
        count: summary.value!.count,
        steps: window.__heard.filter(
          (message) => message.kind === 'core/steps' && message.value?.status === 'running',
        ).length,
        lastStep: summary.value!.steps!.at(-1)?.status,
      },
    };
  });
  check(
    'uncaught while playing: the test says what it had got to, as an error, before the run fails',
    play.uncaught.summary &&
      play.uncaught.summary.status === 'error' &&
      play.uncaught.summary.count === play.uncaught.summary.steps &&
      play.uncaught.summary.count > 3,
    play.uncaught.summary,
  );
  check(
    'uncaught while playing: failed, not during play, the story stays and its play function says no more',
    play.uncaught.fact.phase === 'failed' &&
      play.uncaught.fact.during === null &&
      play.uncaught.fact.message === 'Nobody caught this.' &&
      play.uncaught.storyStays &&
      !play.uncaught.saidAfterwards.includes('core/steps') &&
      !play.uncaught.saidAfterwards.includes('core/render'),
    play.uncaught,
  );

  // 6d. A build: a source map that never answers does not keep a failed run from ending.
  if (isStatic) {
    await page.route('**/*.map', () => {});
    const started = Date.now();
    ran = await run('fixture-subscribe--fails-an-assertion');
    play.noMap = {
      phase: ran.render.phase,
      during: ran.render.during,
      at: ran.render.error.at ?? null,
      afterMs: Date.now() - started,
    };
    check(
      'a source map that never answers: the run still fails, without a place',
      ran.render.phase === 'failed' &&
        ran.render.during === 'play' &&
        play.noMap.at === null &&
        play.noMap.afterMs < 4000,
      play.noMap,
    );
    await page.unroute('**/*.map');
  }

  // 7. A story that throws while it renders is not a failed play function.
  ran = await run('fixture-greeting--throws');
  play.renderFails = {
    phase: ran.render.phase,
    during: ran.render.during ?? null,
    steps: ran.steps.length,
    rootHidden: await page.locator('#turbobook-root').isHidden(),
  };
  check(
    'render throws: failed, not during play, the error where the story would be',
    ran.render.phase === 'failed' && ran.render.during === undefined && play.renderFails.rootHidden,
    play.renderFails,
  );

  // 8. The step debugger is a global: the play function is held after the step it names.
  const stepsNow = () =>
    page.evaluate(() => {
      const steps: Record<number, Partial<Step>> = {};
      const run = window.__heard.at(-1)!.run;
      for (const { value } of window.__heard.filter(
        (message) => message.kind === 'core/steps' && message.run === run,
      ))
        steps[value!.id!] = { ...steps[value!.id!], ...(value as Partial<Step>) };
      return Object.values(steps).map((step) => `${step.id} ${step.name} ${step.status}`);
    });
  const phaseNow = () =>
    page.evaluate(
      () => window.__heard.findLast((message) => message.kind === 'core/render')!.value!.phase,
    );
  await page.goto(
    origin + pageUrl('fixture-subscribe--subscribes', { globals: { pauseAfter: 3 } }),
  );
  await page.waitForFunction(() =>
    window.__heard.some(
      (message) =>
        message.kind === 'core/steps' &&
        message.value?.id === 3 &&
        message.value.status === 'passed',
    ),
  );
  await settle(page, 400);
  play.pause = { after3: { phase: await phaseNow(), steps: await stepsNow() } };
  check(
    'pause: held after step 3, the run not over',
    play.pause.after3.phase === 'rendered' &&
      play.pause.after3.steps.join() ===
        '1 step running,2 canvas.getByLabelText passed,3 userEvent.type passed',
    play.pause.after3,
  );
  if (await page.evaluate(() => Boolean(window.navigation))) {
    const show = (url: string) =>
      page.evaluate(
        (url) =>
          void window.navigation
            .navigate(url, { history: 'replace', info: { turbobook: 2 } })
            .finished?.catch(() => {}),
        url,
      );
    await page.evaluate(() => (window.__mark = 'same document'));
    await show(pageUrl('fixture-subscribe--subscribes', { globals: { pauseAfter: 6 } }));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.kind === 'core/steps' &&
          message.value?.id === 6 &&
          message.value.status === 'passed',
      ),
    );
    await settle(page, 400);
    play.pause.after6 = { phase: await phaseNow(), steps: (await stepsNow()).length };
    await show(pageUrl('fixture-subscribe--subscribes'));
    await page.waitForFunction(ended);
    play.pause.released = {
      phase: await phaseNow(),
      steps: (await stepsNow()).length,
      runs: await page.evaluate(() => window.__heard.at(-1)!.run),
      sameDocument: await page.evaluate(() => window.__mark === 'same document'),
    };
    check(
      'pause: another number moves the hold, none lets the play function finish, all in one run',
      play.pause.after6.phase === 'rendered' &&
        play.pause.after6.steps === 6 &&
        play.pause.released.phase === 'played' &&
        play.pause.released.steps === 16 &&
        play.pause.released.runs === 1 &&
        play.pause.released.sameDocument,
      play.pause,
    );
    // Going back is a rerun with a lower number.
    await show(pageUrl('fixture-subscribe--subscribes', { globals: { pauseAfter: 1 } }));
    await page.evaluate(
      () => void window.navigation.reload({ info: { turbobook: 2 } }).finished?.catch(() => {}),
    );
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.run === 2 &&
          message.kind === 'core/steps' &&
          message.value?.id === 2 &&
          message.value.status === 'passed',
      ),
    );
    await settle(page, 300);
    play.pause.back = { phase: await phaseNow(), steps: await stepsNow() };
    check(
      'pause: going back is a rerun that is held earlier',
      play.pause.back.phase === 'rendered' &&
        play.pause.back.steps.join() === '1 step running,2 canvas.getByLabelText passed',
      play.pause.back,
    );

    // 9. A run that was replaced says nothing more: no step of the story before is heard as the next one's.
    await show(pageUrl('fixture-greeting--plays-on'));
    await page.getByRole('button', { name: /Clicked [3-9]/ }).waitFor();
    await show(pageUrl('fixture-greeting--default'));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.storyId === 'fixture-greeting--default' && message.value?.phase === 'played',
      ),
    );
    await settle(page, 300);
    play.replaced = await page.evaluate(() => ({
      stepsOfTheNextRun: window.__heard.filter(
        (message) =>
          message.kind === 'core/steps' && message.storyId === 'fixture-greeting--default',
      ).length,
      sameDocument: window.__mark === 'same document',
    }));
    check(
      'replaced: the story before says nothing in the next run',
      play.replaced.stepsOfTheNextRun === 0 && play.replaced.sameDocument,
      play.replaced,
    );

    // 9b. A spy made with `spyOn` is its run's: when the next story comes, the method is the object's own again.
    await show(pageUrl('fixture-subscribe--waits-and-spies'));
    await page.waitForFunction(() =>
      window.__heard.some(
        (message) =>
          message.storyId === 'fixture-subscribe--waits-and-spies' &&
          message.value?.phase === 'played',
      ),
    );
    const native = () =>
      page.evaluate(() => String(Storage.prototype.setItem).includes('[native code]'));
    play.spyRestored = { whileShown: await native() };
    await show(pageUrl('fixture-greeting--default'));
    await page.waitForFunction(
      () =>
        window.__heard.findLast((message) => message.kind === 'core/render')!.storyId ===
          'fixture-greeting--default' && window.__heard.at(-1)!.value?.phase === 'played',
    );
    Object.assign(play.spyRestored, {
      afterTheNextStory: await native(),
      sameDocument: await page.evaluate(() => window.__mark === 'same document'),
    });
    check(
      'spyOn: the method is the object’s own again when the next story has come, in the same document',
      play.spyRestored.whileShown === false &&
        play.spyRestored.afterTheNextStory === true &&
        play.spyRestored.sameDocument,
      play.spyRestored,
    );
  }

  // 10. What a story that does not test loads of all this: nothing. And what one that does, loads.
  type Script = { url: string; bytes: number; gzip: number; text: string };
  const loads = async (storyId: string) => {
    const fresh = await context.newPage();
    const scripts: Promise<Script | undefined>[] = [];
    fresh.on('response', (response) => {
      if (response.request().resourceType() !== 'script') return;
      scripts.push(
        response.body().then(
          (body) => ({
            url: response.url(),
            bytes: body.length,
            gzip: gzipSync(body).length,
            text: body.toString(),
          }),
          () => undefined,
        ),
      );
    });
    await fresh.addInitScript(() => {
      window.__heard = [];
      window.addEventListener(
        'message',
        (event: MessageEvent<Heard | null>) =>
          event.data?.turbobook === 2 && window.__heard.push(event.data),
      );
    });
    await fresh.goto(origin + pageUrl(storyId));
    await fresh.waitForFunction(ended);
    await settle(fresh, 300);
    const loaded = (await Promise.all(scripts)).filter((script) => script !== undefined);
    await fresh.close();
    const has = (text: string) => loaded.some((script) => script.text.includes(text));
    // A piece of text that only that library has, and keeps when it is minified.
    const sum = (key: 'bytes' | 'gzip') => loaded.reduce((sum, script) => sum + script[key], 0);
    return {
      scripts: loaded.length,
      bytes: sum('bytes'),
      gzip: sum('gzip'),
      assertions: has('expect-global'),
      domMatchers: has('toHaveAccessibleDescription'),
      userEvents: has('pointerEventsCheck'),
      spy: has('mockImplementationOnce'),
      sourceMaps: has('must be greater than 0'),
      checker: has('dequeuniversity.com/rules'),
    };
  };
  play.loads = {
    plain: await loads('fixture-deep-deeper-deepest-counter--default'),
    spyOnly: await loads('example-button--primary'),
    plays: await loads('fixture-subscribe--subscribes'),
    fails: await loads('fixture-subscribe--fails-an-assertion'),
  };
  const { plain, spyOnly, plays, fails } = play.loads;
  // The accessibility addon is an `afterEach` of every story. It takes no tool, so it makes no story a story with a test.
  check(
    'a story without a spy or a play function loads none of the test API, and the accessibility checker',
    !plain.assertions &&
      !plain.domMatchers &&
      !plain.userEvents &&
      !plain.spy &&
      !plain.sourceMaps &&
      plain.checker,
    plain,
  );
  check(
    'a story with a spy and no play function loads the spy, and nothing else of it',
    spyOnly.spy &&
      !spyOnly.assertions &&
      !spyOnly.domMatchers &&
      !spyOnly.userEvents &&
      !spyOnly.sourceMaps,
    spyOnly,
  );
  check(
    'a story that plays loads the assertions, the user events and the reader of source maps',
    plays.assertions &&
      plays.domMatchers &&
      plays.userEvents &&
      plays.sourceMaps &&
      fails.sourceMaps,
    { plays, fails },
  );
  for (const load of Object.values<Notes>(play.loads))
    for (const key of ['assertions', 'domMatchers', 'userEvents', 'spy', 'sourceMaps', 'checker'])
      if (!load[key]) delete load[key];

  // 11. Dev only: a run someone asks for (Vitest, outside a tab) runs the same stories, and the server keeps how they ended. A stream is not kept.
  if (!isStatic) {
    await fetch(`${base}/api/tests/run.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        storyIds: [
          'fixture-subscribe--fails-an-assertion',
          'fixture-subscribe--subscribes',
          'fixture-greeting--default',
        ],
      }),
    });
    for (
      let run: TestRun = { total: 0, done: 0, running: true, watching: false };
      run.running;
      run = await (await fetch(`${base}/api/tests.json`)).json()
    )
      await new Promise((resolve) => setTimeout(resolve, 100));
    // The server writes what it keeps at most once a second.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const kept: ServerReport[] = JSON.parse(
      readFileSync(path.join(project, 'node_modules/.cache/turbobook/reports.json'), 'utf8'),
    );
    const render = (storyId: string) =>
      kept.find((report) => report.storyId === storyId && report.kind === reports.render.kind)
        ?.value as Whole<RenderFact> | undefined;
    const failed = render('fixture-subscribe--fails-an-assertion');
    play.server = {
      failed: failed && {
        phase: failed.phase,
        status: failed.status,
        during: failed.during,
        at: failed.error?.at,
      },
      passed: render('fixture-subscribe--subscribes')?.phase,
      kinds: [...new Set(kept.map((report) => report.kind))].sort(),
    };
    check(
      'server: the failed assertion is a failed run there too, with its message and place',
      failed?.status === 'error' &&
        failed.during === 'play' &&
        /Expected element to have text content/.test(failed.error.message) &&
        // A file outside the project's folder is named by its place on disk in a run of Vitest.
        failed.error.at?.file ===
          (stories.startsWith('..') ? path.join(project, stories) : placeOf(stories, true)),
      play.server,
    );
    check(
      'server: a play function that passed ended its run',
      play.server.passed === 'played',
      play.server,
    );
    check(
      'server: no stream is kept',
      !play.server.kinds.includes(reports.steps.kind) &&
        !play.server.kinds.includes('actions/calls'),
      play.server.kinds,
    );
    // What the stream said is kept all the same, as the fact a run ends with.
    const test = (storyId: string) =>
      kept.find((report) => report.storyId === storyId && report.kind === reports.test.kind)
        ?.value as Test | undefined;
    play.server.summaries = {
      passed: test('fixture-subscribe--subscribes') && {
        status: test('fixture-subscribe--subscribes')!.status,
        count: test('fixture-subscribe--subscribes')!.count,
      },
      failed: test('fixture-subscribe--fails-an-assertion')?.status,
      untested: test('fixture-greeting--default') ?? null,
    };
    check(
      'server: the summary of a run is kept, with its steps, and a story without a test has none',
      play.server.summaries.passed?.status === 'success' &&
        play.server.summaries.passed.count === 16 &&
        named(test('fixture-subscribe--subscribes')!.steps).join() === named(passedSteps).join() &&
        play.server.summaries.failed === 'error' &&
        play.server.summaries.untested === null,
      play.server.summaries,
    );
  }
  await context.close();
}

// ───────────────────────────── in the manager ─────────────────────────────
if (only.includes('manager')) {
  const context = await newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.__heard = [];
    window.addEventListener(
      'message',
      (event: MessageEvent<Heard | null>) =>
        event.data?.turbobook === 2 && window.__heard.push(event.data),
    );
  });
  const frame = () => page.frameLocator('iframe[data-story-frame]');
  const inFrame = <Result, Arg = undefined>(
    fn: (body: HTMLElement, arg: Arg) => Result,
    arg?: Arg,
  ) =>
    frame()
      .locator('body')
      .evaluate(fn as (body: HTMLElement | SVGElement, arg: unknown) => Result, arg);
  const sidebar = (name: string) =>
    page.getByTestId('sidebar').getByRole('treeitem', { name, exact: true });
  const manager: Notes = (out.manager = {});
  const hasNavigation = await page.evaluate(() => Boolean(window.navigation));

  // 1. Switching stories: one frame, one document.
  await page.goto(`${base}/story/example-button--primary`);
  await frame().getByRole('button', { name: 'Button' }).waitFor();
  await page.evaluate(() => (window.__mark = 'same manager'));
  await inFrame(() => (window.__mark = 'same story page'));
  const frames = [];
  for (const name of ['Secondary', 'Large', 'Small', 'Primary']) {
    await sidebar(name).click();
    await page.waitForFunction(
      (name) =>
        document
          .querySelector<HTMLIFrameElement>('iframe[data-story-frame]')!
          .dataset.storyFrame!.endsWith(name.toLowerCase()),
      name,
    );
    await frame()
      .locator(
        name === 'Large'
          ? '.storybook-button--large'
          : name === 'Small'
            ? '.storybook-button--small'
            : name === 'Secondary'
              ? '.storybook-button--secondary'
              : '.storybook-button--primary.storybook-button--medium',
      )
      .waitFor();
    frames.push(await page.locator('iframe').count());
  }
  manager.switch = {
    frames,
    storyPageKept: await inFrame(() => window.__mark === 'same story page'),
    managerKept: await page.evaluate(() => window.__mark === 'same manager'),
    historyLength: await page.evaluate(() => history.length),
  };
  check(
    'manager switch: one frame',
    frames.every((count) => count === 1),
    frames,
  );
  if (hasNavigation) check('manager switch: the story page is kept', manager.switch.storyPageKept);

  // 2. The toolbar's "Reload story" runs it again, in place.
  await page.goto(`${base}/story/fixture-greeting--default`);
  await frame()
    .getByRole('button', { name: /Clicked/ })
    .click();
  await inFrame(() => (window.__mark = 'same story page'));
  await page.getByRole('button', { name: 'Reload story' }).click();
  await frame().getByRole('button', { name: 'Clicked 0 times' }).waitFor();
  manager.rerun = { storyPageKept: await inFrame(() => window.__mark === 'same story page') };
  if (hasNavigation) check('manager rerun: in place', manager.rerun.storyPageKept);

  // 3. A story keeps what it changes itself: the manager's URL and Controls stay as they were.
  await page.goto(`${base}/story/fixture-greeting--default`);
  await frame().getByLabel('Name').fill('Linus');
  await frame().getByText('Hi, Linus!').waitFor();
  manager.ownState = {
    url: decodeURIComponent(page.url().split('?')[1] ?? ''),
    control: await page.getByLabel('Set name').inputValue(),
  };
  check(
    'manager own state: URL and control stay',
    manager.ownState.url === '' && manager.ownState.control === 'world',
    manager.ownState,
  );

  // 4. A link to another story is a navigation of the manager, with a history entry.
  await page.goto(`${base}/story/fixture-greeting--links-to-another?panel=actions`);
  await frame().getByRole('button', { name: 'Show the played story' }).click();
  await frame().getByText('Hello, Storybook!').waitFor();
  manager.link = { url: page.url().replace(base, '') };
  await page.goBack();
  await frame().getByRole('button', { name: 'Show the played story' }).waitFor();
  manager.link.back = page.url().replace(base, '');
  check(
    'manager link: URL follows, panel kept, Back returns',
    manager.link.url === '/story/fixture-greeting--played?panel=actions' &&
      manager.link.back === '/story/fixture-greeting--links-to-another?panel=actions',
    manager.link,
  );

  // 5. A key pressed in the story reaches the manager's shortcuts: the next story.
  await frame().locator('body').press('Alt+ArrowRight');
  await page.waitForURL(/fixture-greeting--isolated/);
  manager.keys = { shortcutFromTheStory: page.url().replace(base, '') };

  // 6. A story that fails: the frame shows why, and the shell says so.
  await page.goto(`${base}/story/fixture-greeting--throws`);
  await page.getByTestId('story-status').waitFor();
  manager.failure = {
    status: await page.getByTestId('story-status').innerText(),
    title: await page.getByTestId('story-status').getAttribute('title'),
    frame: (await frame().locator('#turbobook-error').innerText()).split('\n')[0],
  };
  check(
    'manager failure',
    /throws while it renders/.test(manager.failure.title) &&
      /throws while it renders/.test(manager.failure.frame),
    manager.failure,
  );
  await sidebar('Default').click();
  await frame().getByText('Hi, world!').waitFor();
  check(
    'manager failure: gone with the next story',
    (await page.getByTestId('story-status').count()) === 0,
  );
  await page
    .screenshot({
      path: process.env.SHOTS ? `${process.env.SHOTS}/story-page-failure-next.png` : undefined,
    })
    .catch(() => {});

  // 6b. An assertion that fails in a play function: the story stays in the frame with the reason under it, and the shell says so.
  await page.goto(`${base}/story/fixture-subscribe--fails-an-assertion`);
  await page.getByTestId('story-status').waitFor();
  manager.assertion = {
    status: await page.getByTestId('story-status').innerText(),
    title: (await page.getByTestId('story-status').getAttribute('title'))!
      .split('\n\n')
      .slice(0, 2)
      .join(' | '),
    storyStays: await frame().getByRole('alert').isVisible(),
    frame: (await frame().locator('#turbobook-error').innerText())
      .split('\n\n')
      .slice(0, 3)
      .join(' | '),
  };
  check(
    'manager assertion: the shell says the run failed, with the message',
    /Expected element to have text content/.test(manager.assertion.title) &&
      manager.assertion.storyStays &&
      manager.assertion.frame.includes(
        `at ${placeOf(projectFile('src/stories/Subscribe.stories'), !isStatic)}:`,
      ),
    manager.assertion,
  );
  await page
    .screenshot({
      path: process.env.SHOTS ? `${process.env.SHOTS}/play-fails-manager.png` : undefined,
    })
    .catch(() => {});
  await page.goto(`${base}/story/fixture-subscribe--subscribes`);
  await frame().getByRole('status').waitFor();
  await page.waitForFunction(() =>
    window.__heard.some(
      (message) =>
        message.storyId === 'fixture-subscribe--subscribes' && message.value?.phase === 'played',
    ),
  );
  manager.passes = {
    status: await page.getByTestId('story-status').count(),
    steps: await page.evaluate(
      () =>
        new Set(
          window.__heard
            .filter(
              (message) =>
                message.kind === 'core/steps' &&
                message.storyId === 'fixture-subscribe--subscribes',
            )
            .map((message) => message.value?.id),
        ).size,
    ),
  };
  check(
    'manager: a play function that passes has no failure, and its steps reach the manager',
    manager.passes.status === 0 && manager.passes.steps === 16,
    manager.passes,
  );
  await page
    .screenshot({
      path: process.env.SHOTS ? `${process.env.SHOTS}/play-passes-manager.png` : undefined,
    })
    .catch(() => {});

  // 7. A flood: a control that changes an arg every 6 ms, 400 times, as a slider that is dragged does.
  await page.goto(`${base}/story/fixture-greeting--default`);
  await frame().getByText('Hi, world!').waitFor();
  await inFrame(() => (window.__mark = 'same story page'));
  await page.getByLabel('Set name').evaluate(async (field) => {
    const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!;
    for (let i = 1; i <= 400; i++) {
      setValue.call(field, `value ${i}`);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 6));
    }
  });
  await page.waitForTimeout(1500);
  manager.flood = {
    changes: 400,
    last: await frame().locator('p').first().innerText(),
    storyPageKept: await inFrame(() => window.__mark === 'same story page'),
    managerUrl: new URL(page.url()).searchParams.get('args'),
  };
  check(
    'manager flood: the last value arrives, in the story and in the URL',
    manager.flood.last === 'Hi, value 400!' && manager.flood.managerUrl?.includes('value 400'),
    manager.flood,
  );

  // 8. A story navigates itself away and its page is reloaded there: the frame is sent back to the story.
  await page.goto(`${base}/story/fixture-greeting--default`);
  await frame().getByText('Hi, world!').waitFor();
  await inFrame(() => (window.__mark = 'the page before'));
  const started = Date.now();
  await inFrame(() => {
    history.pushState(null, '', '/somewhere/else');
    location.reload();
  });
  // The page that loads there is not a story page. The frame sends it back at once.
  await page.waitForFunction(() => {
    const story = document.querySelector<HTMLIFrameElement>('iframe[data-story-frame]')!
      .contentWindow as typeof window;
    return (
      story.__mark === undefined &&
      story.location.pathname.includes('/preview/fixture-greeting--default') &&
      story.document.querySelector('#turbobook-root p')
    );
  });
  manager.silentPage = {
    backAfterMs: Date.now() - started,
    shows: await frame().locator('p').first().innerText(),
  };

  // 10. Docs: the frames of a page are a pool. On the next page they show other stories, and those that had loaded are not loaded again.
  const docs = (id: string) =>
    page.evaluate((id) => void window.__turbobookRouter.navigate({ to: `/docs/${id}` }), id);
  const docFrames = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')].map(
        (frame) => ({
          story: frame.dataset.storyFrame,
          loaded: frame.contentWindow!.location.href !== 'about:blank',
          kept: (frame.contentWindow as typeof window).__mark === 'same story page',
          shows: frame
            .contentDocument!.getElementById('turbobook-root')
            ?.innerText.trim()
            .slice(0, 30),
        }),
      ),
    );
  await page.goto(`${base}/docs/example-button--docs`);
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')].every((frame) =>
      frame.contentDocument?.querySelector('#turbobook-root button'),
    ),
  );
  await page.evaluate(() =>
    document
      .querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')
      .forEach((frame) => ((frame.contentWindow as typeof window).__mark = 'same story page')),
  );
  const first = await docFrames();
  await docs('example-swatch--docs');
  await page.waitForFunction(
    () =>
      document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]').length > 4 &&
      document
        .querySelector<HTMLIFrameElement>('iframe[data-story-frame]')!
        .contentDocument?.querySelector('#turbobook-root > *') &&
      document
        .querySelector<HTMLIFrameElement>('iframe[data-story-frame]')!
        .dataset.storyFrame!.startsWith('example-swatch'),
  );
  await page.waitForTimeout(500);
  const second = await docFrames();
  await docs('example-button--docs');
  await page.waitForFunction(
    (frames) =>
      document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]').length === frames &&
      [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')].every((frame) =>
        frame.contentDocument?.querySelector('#turbobook-root button'),
      ),
    first.length,
  );
  const third = await docFrames();
  manager.docsPool = {
    firstPage: { frames: first.length, loaded: first.filter((frame) => frame.loaded).length },
    nextPage: {
      frames: second.length,
      loaded: second.filter((frame) => frame.loaded).length,
      keptAlive: second.filter((frame) => frame.kept).length,
      firstShows: second[0].shows,
    },
    backAgain: {
      frames: third.length,
      keptAlive: third.filter((frame) => frame.kept).length,
      shows: third.map((frame) => frame.shows),
    },
  };
  if (hasNavigation)
    check(
      'docs pool: live frames are kept and shown other stories',
      manager.docsPool.nextPage.keptAlive === first.length &&
        manager.docsPool.backAgain.keptAlive === first.length,
      manager.docsPool,
    );
  check(
    'docs pool: a frame out of sight is not loaded by a change of page',
    manager.docsPool.nextPage.loaded < second.length,
    manager.docsPool.nextPage,
  );

  // 9. What the story page said before the manager's own script ran is not lost.
  await page.goto(`${base}/story/example-button--primary?panel=actions`);
  await page.getByTestId('rendered').waitFor();
  manager.early = {
    renderedLine: await page.getByTestId('rendered').innerText(),
    kinds: [...new Set((await page.evaluate(() => window.__heard)).map((message) => message.kind))],
  };
  await context.close();
}

// ───────────────────────────── hot updates (dev) ─────────────────────────────
if (only.includes('hot') && !isStatic && browserName === 'chrome') {
  const context = await newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.__heard = [];
    window.addEventListener(
      'message',
      (event: MessageEvent<Heard | null>) =>
        event.data?.turbobook === 2 && window.__heard.push(event.data),
    );
  });
  const frame = () => page.frameLocator('iframe[data-story-frame]');
  const inFrame = <Result, Arg = undefined>(
    fn: (body: HTMLElement, arg: Arg) => Result,
    arg?: Arg,
  ) =>
    frame()
      .locator('body')
      .evaluate(fn as (body: HTMLElement | SVGElement, arg: unknown) => Result, arg);
  const runs = () =>
    page.evaluate(
      () => window.__heard.filter((message) => message.value?.phase === 'loading').length,
    );
  const hot: Notes = (out.hot = {});
  const storyFile = path.join(project, projectFile('src/stories/Greeting.stories'));
  const componentFile = path.join(project, projectFile('src/stories/Greeting'));
  const story = readFileSync(storyFile, 'utf8');
  const component = readFileSync(componentFile, 'utf8');
  try {
    await page.goto(`${base}/story/fixture-greeting--played`);
    await frame().getByText('Hello, Storybook!').waitFor();
    await inFrame(() => (window.__mark = 'same story page'));

    // The story's own file, while it is on screen: it runs again in place.
    let before = await runs();
    writeFileSync(storyFile, story.replace("greeting: 'Hello'", "greeting: 'Good day'"));
    await frame().getByText('Good day, Storybook!').waitFor();
    hot.storyOnScreen = {
      inPlace: await inFrame(() => window.__mark === 'same story page'),
      newRuns: (await runs()) - before,
    };
    check(
      'hot: story on screen runs again in place',
      hot.storyOnScreen.inPlace && hot.storyOnScreen.newRuns === 1,
      hot.storyOnScreen,
    );

    // A component under it: Fast Refresh (or Vue's own hot update) shows it again. Not a run, so the play function does not run again.
    before = await runs();
    // `{greeting}, {typed}!` in React, `{{ greeting }}, {{ typed }}!` in Vue.
    writeFileSync(componentFile, component.replace(/(greeting\W*), (\W*typed)/, '$1, dear $2'));
    await frame().getByText('Good day, dear Storybook!').waitFor();
    hot.component = {
      inPlace: await inFrame(() => window.__mark === 'same story page'),
      newRuns: (await runs()) - before,
    };
    check(
      'hot: a component is refreshed without a run',
      hot.component.inPlace && hot.component.newRuns === 0,
      hot.component,
    );
    writeFileSync(componentFile, component);
    await frame().getByText('Good day, Storybook!').waitFor();

    // The story's file while another story is on screen: the edit is there when it is shown again.
    const go = (to: string) =>
      page.evaluate((to) => void window.__turbobookRouter.navigate({ to }), to);
    await go('/story/example-button--primary');
    await frame().getByRole('button', { name: 'Button' }).waitFor();
    before = await runs();
    writeFileSync(storyFile, story.replace("greeting: 'Hello'", "greeting: 'Welcome back'"));
    await page.waitForTimeout(500);
    const ranMeanwhile = (await runs()) - before;
    await go('/story/fixture-greeting--played');
    await frame()
      .getByText(/, Storybook!/)
      .waitFor();
    hot.storyOffScreen = {
      shows: await frame().locator('p').first().innerText(),
      inPlace: await inFrame(() => window.__mark === 'same story page'),
      ranMeanwhile,
    };
    check(
      'hot: an edit to a story that is off screen is there when it is shown',
      hot.storyOffScreen.shows === 'Welcome back, Storybook!' &&
        hot.storyOffScreen.inPlace &&
        ranMeanwhile === 0,
      hot.storyOffScreen,
    );

    // A story file that stops loading while its story is on screen: Vite says why over the story, which stays as it was.
    const brokenStory = `import './not-there';\n${story}`;
    writeFileSync(storyFile, brokenStory);
    await frame().locator('vite-error-overlay').waitFor({ state: 'attached' });
    hot.breaksOnScreen = {
      storyStays: await frame()
        .getByText(/, Storybook!/)
        .isVisible(),
      failed: (await page.getByTestId('story-status').count()) > 0,
    };
    writeFileSync(storyFile, story);
    await frame().getByText('Hello, Storybook!').waitFor({ timeout: 10000 });

    // The same file, broken before the page loads: the run fails with Vite's reason, and runs again once the file is fixed.
    writeFileSync(storyFile, brokenStory);
    await page.waitForTimeout(500);
    await page.goto(`${base}/story/fixture-greeting--played`);
    await page.getByTestId('story-status').waitFor();
    hot.brokenAtLoad = {
      reason: (await page.getByTestId('story-status').getAttribute('title'))!
        .split('\n')[0]
        .slice(0, 200),
      page: (await frame().locator('#turbobook-error').innerText()).split('\n')[0].slice(0, 200),
    };
    writeFileSync(storyFile, story);
    await frame().getByText('Hello, Storybook!').waitFor({ timeout: 10000 });
    hot.brokenAtLoad.recovered = (await page.getByTestId('story-status').count()) === 0;
    check(
      'hot: a story file that was broken at load says why and recovers',
      /not-there/.test(hot.brokenAtLoad.reason) && hot.brokenAtLoad.recovered,
      hot.brokenAtLoad,
    );
  } finally {
    writeFileSync(storyFile, story);
    writeFileSync(componentFile, component);
  }
  await context.close();
}

out.problems = problems;
console.log(JSON.stringify(out, null, 2));
await browser.close();
process.exitCode = problems.length ? 1 : 0;
