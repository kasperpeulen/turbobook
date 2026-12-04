// The command line and the Node SDK, against the dev server or a static build at a URL: the
// catalog, a component, a story as data, and a run (dev) or the word that a build cannot run (static).
// Then the SDK from the project's folder, which attaches to the dev server when this checkout runs
// one and otherwise starts the project in its own process.
// Usage: node tools/cli-check.ts [base] [--static]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` should be empty.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { connect, parseResponse } from '../packages/turbobook/src/node/connect.ts';
import { project, projectFile } from './project.ts';

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const live = !args.includes('--static');
const cli = path.join(import.meta.dirname, '../packages/turbobook/src/node/cli.ts');

const passed: string[] = [];
const failed: object[] = [];
const check = (name: string, ok: boolean, detail?: unknown) =>
  ok ? passed.push(name) : failed.push({ name, detail });

/** The command line, as an agent runs it: what it printed, what it said aside, how it ended. */
const turbobook = (...words: string[]) => {
  const { stdout, stderr, status } = spawnSync(process.execPath, [cli, '--url', base, ...words], {
    cwd: project,
    encoding: 'utf8',
  });
  return { stdout, stderr, status };
};

const catalog = turbobook();
check(
  'the catalog lists the tools',
  catalog.status === 0 && catalog.stdout.includes('- `component/<componentId>`'),
  catalog,
);
check(
  'the catalog says whether runs can be asked for',
  catalog.stdout.includes(live ? 'Stories can be run here' : 'This is a static build'),
  catalog.stdout.slice(0, 600),
);
check(
  'what it talked to is on stderr, not in the answer',
  catalog.stderr.startsWith('turbobook: ') && !catalog.stdout.includes('turbobook: '),
  catalog.stderr,
);

const component = turbobook('component/example-button');
// How the project's story file imports the button: `import { Button } from './Button';` in React, `import Button from './Button.vue';` in Vue.
const importButton = /^import .*\bButton\b.* from '\.\/Button(\.\w+)?';$/m.exec(
  readFileSync(path.join(project, projectFile('src/stories/Button.stories')), 'utf8'),
)![0];
check(
  'a component reads with its props, its import and its stories',
  component.stdout.includes('| label | `string` |') &&
    component.stdout.includes(importButton) &&
    component.stdout.includes('### Primary: `example-button--primary`'),
  component.stdout.slice(0, 800),
);
check(
  'a long answer is cut at the budget, and says so',
  /were cut\. Ask for less/.test(turbobook('--budget', '200', 'component/example-button').stdout),
);

const story = turbobook('story/example-button--primary.json');
check(
  '`.json` is the data',
  story.status === 0 && JSON.parse(story.stdout).id === 'example-button--primary',
  story.stdout.slice(0, 300),
);

const missing = turbobook('story/no--such-story');
check(
  'an address with nothing exits 1 and says why on stderr',
  missing.status === 1 &&
    (live
      ? missing.stderr.includes('There is no story "no--such-story"')
      : missing.stderr.includes('A static build has no answer at story/no--such-story')),
  missing,
);
check(
  'a read with key=value is a wrong command: exit 2',
  turbobook('story/example-button--primary', 'x=1').status === 2,
);

const run = turbobook('tests/run', 'storyIds=example-button--primary');
if (live) {
  const unknown = turbobook('tests/run', 'storyIds=no--such-story');
  check(
    'a run of a story that is not there says so, and runs nothing',
    unknown.status === 1 && unknown.stderr.includes('There is no story "no--such-story"'),
    unknown,
  );
}
const sidebar = turbobook('sidebar');
check(
  'an address that is not a tool still answers, as its JSON',
  sidebar.status === 0 && sidebar.stdout.startsWith('```json'),
  sidebar.stdout.slice(0, 200),
);
if (live)
  check(
    'a run answers when it is over, with how the story came out',
    run.status === 0 && run.stdout.includes('1 passed'),
    run,
  );
else
  check(
    'a static build cannot run: exit 1, and it says so',
    run.status === 1 && run.stderr.includes('needs a dev server'),
    run,
  );

// The SDK, from the project's folder: attached to this checkout's dev server, or the project in this process.
await using sdk = await connect({ cwd: project });
// The dev server this check is given is this checkout's: the SDK finds it from the project's folder.
// Next to a static build it may or may not run, so either way is right there.
check(
  'the SDK attaches to the dev server that runs, found from the project',
  live
    ? sdk.mode === 'attached' && sdk.url === base
    : sdk.mode === 'attached' || sdk.mode === 'local',
  { mode: sdk.mode, url: sdk.url },
);
const typed = await parseResponse(
  sdk.api().story[':storyId'].$get({ param: { storyId: 'example-button--primary' } }),
);
check(
  'the SDK reads a story through the typed client',
  typed.title === 'Example/Button',
  typed.title,
);
check(
  'the SDK reads any address as text',
  (await (await sdk.fetch('components.md')).text()).startsWith('# Components ('),
);

console.log(JSON.stringify({ base, live, sdk: sdk.mode, passed, failed }, null, 2));
if (failed.length > 0) process.exitCode = 1;
await sdk.close();
// A project started in this process leaves handles open (its config's watcher): the check is over.
process.exit();
