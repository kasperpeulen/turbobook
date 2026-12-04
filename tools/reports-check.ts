// Checks that what a story reports reaches a page with its first paint, and that a report of older
// code is never served. Runs against the dev server: it edits files of the host app and puts them back.
// Usage: node tools/reports-check.ts http://localhost:6700/__turbobook
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { controlsOf } from '../packages/turbobook/src/addons/controls/rows.ts';
import type {
  ChangeSignal,
  ProjectTools,
  Story,
} from '../packages/turbobook/src/shared/contracts.ts';

/** The answer of the Controls panel's endpoint. */
type Controls = ReturnType<typeof controlsOf>;
/** A change signal, with the id of its event. */
type Signal = ChangeSignal & { id: string };

const origin = process.argv[2] ?? 'http://localhost:6700/__turbobook';
const host = path.join(import.meta.dirname, '../host');
const problems: string[] = [];
const out: Record<string, unknown> = { problems };
const check = (name: string, ok: unknown, detail?: unknown) =>
  void (ok || problems.push(detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`));
const text = async (pathname: string) => (await fetch(origin + pathname)).text();
/** An answer of the API, by its address. */
const json = async <Answer>(address: string): Promise<Answer> =>
  (await fetch(`${origin}/api/${address}.json`)).json();
const controls = (id: string) => json<Controls>(`controls/${id}`);
const valueOf = (body: Controls, name: string) => body.rows.find((row) => row.name === name)?.value;

/** The change signal, as a manager hears it. `since(mark)` is what arrived after a point in time. */
async function listen(lastEventId?: string) {
  const abort = new AbortController();
  const response = await fetch(`${origin}/_events`, {
    signal: abort.signal,
    headers: lastEventId ? { 'last-event-id': lastEventId } : {},
  });
  const events: Signal[] = [];
  (async () => {
    let buffer = '';
    for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
      buffer += chunk;
      for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
        const fields = Object.fromEntries(
          buffer
            .slice(0, end)
            .split('\n')
            .map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]),
        );
        buffer = buffer.slice(end + 2);
        if (fields.data) events.push({ id: fields.id, ...JSON.parse(fields.data) });
      }
    }
  })().catch(() => {});
  return { events, close: () => abort.abort() };
}
const until = async (test: () => boolean | Promise<boolean>, ms = 5000) => {
  for (
    const started = Date.now();
    Date.now() - started < ms;
    await new Promise((resolve) => setTimeout(resolve, 20))
  )
    if (await test()) return true;
  return false;
};
const edit = (file: string, change: (source: string) => string) => {
  const original = readFileSync(path.join(host, file), 'utf8');
  writeFileSync(path.join(host, file), change(original));
  return () => writeFileSync(path.join(host, file), original);
};

const FIXTURE = 'example-button--from-fixture';
const OTHER = 'example-header--logged-in';

// 1. First paint. The values of a story the text does not spell out are in the HTML of its page.
{
  const html = await text(`/story/${FIXTURE}/controls`);
  check('a value from an imported fixture is in the first HTML', html.includes('Save changes'));
  check(
    'options computed from the fixture are in the first HTML',
    html.includes('Discard') && html.includes('Publish'),
  );
  const story = await json<Pick<Story, 'prepared'>>(`story/${FIXTURE}`);
  check(
    'the layout a story composes is known',
    story.prepared?.parameters.layout === 'centered',
    story.prepared?.parameters,
  );
  check(
    'args that a story spreads from a fixture are known',
    story.prepared?.args.label === 'Save changes',
    story.prepared?.args,
  );
  const project = await json<ProjectTools>('tools');
  const theme = project.tools.find((tool) => tool.name === 'theme');
  check(
    'the toolbar menu the preview file declares is known to the server, and where it starts',
    theme?.items?.length === 2 && project.initialGlobals.theme === 'light',
    project,
  );
  await controls(FIXTURE);
  const docs = await text('/docs/example-swatch--docs');
  const heights = [
    ...docs.matchAll(/<iframe[^>]*data-story-frame="[^"]+"[^>]*height="(\d+)"/g),
  ].map((match) => Number(match[1]));
  out.docsFrameHeights = [...new Set(heights)];
  check(
    'every frame of a docs page has its measured height in the first HTML',
    heights.length === 24 && new Set(heights).size > 1,
    heights,
  );
}

// 2. A change reaches exactly the stories that use the file, and the old value is gone at once.
{
  const signal = await listen();
  await until(() => signal.events.length > 0);
  const epoch = signal.events[0]?.epoch;
  let mark = signal.events.length;
  const started = Date.now();
  const restore = edit('src/stories/Button.fixtures.ts', (source) =>
    source.replace("save: 'Save changes'", "save: 'Saved'"),
  );
  try {
    check(
      'the story that uses the fixture is signalled',
      await until(() =>
        signal.events.slice(mark).some((event) => event.key === `story:${FIXTURE}`),
      ),
    );
    out.signalAfterSaveMs = Date.now() - started;
    // From the signal on, the server never answers with the old value: it has the new one, or none yet.
    const first = valueOf(await controls(FIXTURE), 'label');
    check(
      'no value of the old code after the signal',
      first === 'Saved' || first === undefined,
      first,
    );
    check(
      'the new value arrives',
      await until(async () => valueOf(await controls(FIXTURE), 'label') === 'Saved'),
    );
    out.newValueAfterSaveMs = Date.now() - started;
    await new Promise((resolve) => setTimeout(resolve, 300));
    const keys = signal.events.slice(mark).map((event) => event.key);
    out.signalledByFixtureEdit = [...new Set(keys)];
    // A story whose reports are other ones now can have another status for a moment: `statuses` says so, and names no story.
    check(
      'only the stories of the file that imports the fixture are signalled',
      keys.every(
        (key) =>
          key.startsWith('story:example-button--') ||
          key.startsWith('component:') ||
          key === 'statuses',
      ),
      keys,
    );
    const named = (key: string) =>
      signal.events.slice(mark).find((event) => event.key.startsWith(key))?.paths ?? [];
    out.answersOfTheStory = named(`story:${FIXTURE}`);
    check(
      'the signal names the answers that were computed from the story',
      [`story/${FIXTURE}`, `controls/${FIXTURE}`].every((address) =>
        named(`story:${FIXTURE}`).includes(address),
      ),
      named(`story:${FIXTURE}`),
    );
    check(
      'and the one that was computed from the component, under its own key',
      named('component:').includes(`controls/${FIXTURE}`) &&
        !named('component:').includes(`story/${FIXTURE}`),
      named('component:'),
    );
    check(
      'the place of a signal counts up',
      signal.events.every(
        (event, i, all) =>
          i === 0 || Number(event.id.split(':')[1]) > Number(all[i - 1].id.split(':')[1]),
      ),
    );
    check(
      'every signal carries the epoch',
      signal.events.every((event) => event.epoch === epoch),
    );
  } finally {
    mark = signal.events.length;
    restore();
  }
  check(
    'the story is signalled again when the file is put back',
    await until(() => signal.events.slice(mark).some((event) => event.key === `story:${FIXTURE}`)),
  );
  check(
    'the first value is back',
    await until(async () => valueOf(await controls(FIXTURE), 'label') === 'Save changes'),
  );

  // A save that changes nothing changes no revision: nobody is told, and no story runs again.
  await new Promise((resolve) => setTimeout(resolve, 500));
  mark = signal.events.length;
  edit('src/stories/Button.fixtures.ts', (source) => source);
  await new Promise((resolve) => setTimeout(resolve, 500));
  check(
    'a save without a change signals no story',
    !signal.events.slice(mark).some((event) => event.key.startsWith('story:')),
    signal.events.slice(mark),
  );

  // Two saves right after each other, as an editor that formats on save makes them, with a run of
  // the story in between. Whatever order Vite and the browser see them in, the value that stays is the last one.
  for (const gap of [5, 15, 25, 40, 60, 90]) {
    const restore = edit('src/stories/Button.fixtures.ts', (source) =>
      source.replace("save: 'Save changes'", `save: 'First ${gap}'`),
    );
    controls(FIXTURE).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, gap));
    edit('src/stories/Button.fixtures.ts', (source) =>
      source.replace(`save: 'First ${gap}'`, `save: 'Second ${gap}'`),
    );
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const value = valueOf(await controls(FIXTURE), 'label');
    restore();
    check(
      `after two saves ${gap} ms apart the value is that of the second`,
      value === `Second ${gap}`,
      value,
    );
    await until(async () => valueOf(await controls(FIXTURE), 'label') === 'Save changes');
  }

  // 3. A dropped connection: connecting again with the last id it saw gives what it missed, and only that.
  // The stories of the saves above run again once the saving has stopped for five seconds. Wait that out.
  for (
    let count = -1;
    count !== signal.events.length;
    await new Promise((resolve) => setTimeout(resolve, 7000))
  )
    count = signal.events.length;
  const seen = signal.events.at(-1);
  signal.close();
  const restoreHeader = edit('src/stories/Header.tsx', (source) =>
    source.replace('Acme', 'Acme Inc'),
  );
  const again = await listen(seen!.id);
  try {
    check(
      'a manager that connects again hears what it missed',
      await until(() => again.events.some((event) => event.key === `story:${OTHER}`)),
      again.events,
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    out.missedWhileAway = [
      ...new Set(again.events.map((event) => event.key.replace(/:\/.*\//, ':…/'))),
    ];
    check(
      'and nothing it already had',
      !again.events.some(
        (event) => event.key.startsWith('story:example-button--') || event.key === 'link',
      ),
      again.events,
    );
  } finally {
    restoreHeader();
    await until(() => again.events.filter((event) => event.key === `story:${OTHER}`).length > 1);
    again.close();
  }
}

console.log(JSON.stringify(out, null, 2));
process.exit(problems.length > 0 ? 1 : 0);
