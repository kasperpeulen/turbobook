// Every story of the project, as its server last ran it: which failed and why, and what the
// accessibility check found. It asks the API, so it works against a dev server and a static build.
// A story tagged `!test` may fail: it says it is not a test (Storybook's tag, which the build reads
// too). Any other story fails this check when it failed, or when its run did not get
// to its end.
// Usage: node tools/stories-report.ts <base>     e.g. http://localhost:6700/__turbobook
import { a11yResult, type A11yParameters } from '../packages/addon-a11y/src/report.ts';
import type {
  ErrorInfo,
  FactFields,
  Story,
  TestFact,
  TestRun,
} from '../packages/turbobook/src/shared/contracts.ts';
import type { Row } from '../packages/turbobook/src/shared/tree.ts';

/** The answer at `story/<id>`: what a tab shows of each fact, not the facts themselves. */
type Answer = Pick<Story, 'prepared' | 'status' | 'tags'> & { facts: Record<string, FactFields> };
/** The answer of the Interactions addon's endpoint. */
type Interactions = { test: TestFact | null; error: Pick<ErrorInfo, 'message'> | null };

const [base = 'http://localhost:6700/__turbobook'] = process.argv.slice(2);
const get = async <Body>(address: string): Promise<Body> =>
  (await fetch(`${base}/api/${address}.json`)).json();

/**
 * The accessibility check is the last thing a run does, in both preview files of this project. So
 * a story that has its result got to the end of its run, and one whose test never ended has none:
 * the server keeps what such a story said until it gave up on it. A story that switches the check
 * off has ended once it was prepared.
 */
const ended = ({ prepared, facts }: Answer) =>
  Boolean(
    prepared &&
    (facts[a11yResult.kind] ||
      (prepared.parameters.a11y as A11yParameters | undefined)?.test === 'off'),
  );

const stories = (await get<Row[]>('sidebar')).filter((row) => row[2] === 's').map((row) => row[0]);
// A dev server runs nothing until someone asks: this asks for a run of every story, as the test
// widget does, and waits for it. A static build ran its stories when it was built, and has no such address.
const asked = await fetch(`${base}/api/tests/run.json`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: '{}',
}).catch(() => undefined);
if (asked?.ok)
  while ((await get<TestRun>('tests')).running)
    await new Promise((resolve) => setTimeout(resolve, 100));
const answers = new Map(
  await Promise.all(stories.map(async (id) => [id, await get<Answer>(`story/${id}`)] as const)),
);

const failed: { id: string; error: string }[] = [];
const a11y: { id: string; status: FactFields['status']; count: number }[] = [];
for (const [id, story] of answers) {
  const found = story.facts[a11yResult.kind];
  if (found?.count) a11y.push({ id, status: found.status, count: found.count });
  if (story.status !== 'error') continue;
  const { test, error } = await get<Interactions>(`interactions/${id}`);
  const step = test?.steps.find((step) => step.status === 'failed');
  failed.push({
    id,
    error:
      ((step?.status === 'failed' ? step.error : undefined) ?? error)?.message
        .split('\n')
        .slice(0, 6)
        .join('\n') ?? (found?.status === 'error' ? 'accessibility' : 'unknown'),
  });
}
const mayFail = (id: string) => answers.get(id)!.tags.includes('!test');
const unexpected = failed.filter(({ id }) => !mayFail(id));
const notEnded = stories.filter((id) => !mayFail(id) && !ended(answers.get(id)!));
console.log(
  JSON.stringify(
    {
      stories: stories.length,
      notEnded,
      failed: unexpected,
      failedOnPurpose: failed.length - unexpected.length,
      a11y,
    },
    null,
    2,
  ),
);
process.exitCode = unexpected.length > 0 || notEnded.length > 0 ? 1 : 0;
