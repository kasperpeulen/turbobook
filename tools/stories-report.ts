// Every story of the project, as its server last ran it: which failed and why, and what the
// accessibility check found. It asks the API, so it works against a dev server and a static build.
// A story under `Fixture` may fail: some of them are there to. Any other story fails this check
// when it failed, or when its run did not get to its end.
// Usage: node tools/stories-report.ts <base>     e.g. http://localhost:6700/__turbobook
import { a11yResult } from '../packages/addon-a11y/src/report.ts';
import type { ErrorInfo, FactFields, Story, TestFact } from '../packages/turbobook/src/shared/contracts.ts';
import type { Row } from '../packages/turbobook/src/shared/tree.ts';

/** The answer at `story/<id>`: what a tab shows of each fact, not the facts themselves. */
type Answer = Pick<Story, 'prepared' | 'status'> & { facts: Record<string, FactFields> };
/** The answer of the Interactions addon's endpoint. */
type Interactions = { test: TestFact | null; error: Pick<ErrorInfo, 'message'> | null };

const [base = 'http://localhost:6700/__turbobook'] = process.argv.slice(2);
const get = async <Body>(address: string): Promise<Body> => (await fetch(`${base}/api/${address}.json`)).json();

/**
 * The accessibility check is the last thing a run does, in both preview files of this project. So
 * a story that has its result got to the end of its run, and one whose test never ended has none:
 * the server keeps what such a story said until it gave up on it.
 */
const ended = (story: Answer) => Boolean(story.prepared && story.facts[a11yResult.kind]);

const stories = (await get<Row[]>('sidebar')).filter((row) => row[2] === 's').map((row) => row[0]);
const answers = new Map<string, Answer>();
// A dev server that has just started, or just heard of a change, is still running its stories.
for (const deadline = Date.now() + 60_000; ; await new Promise((resolve) => setTimeout(resolve, 1000))) {
  for (const id of stories) if (!answers.has(id) || !ended(answers.get(id)!)) answers.set(id, await get<Answer>(`story/${id}`));
  if (stories.every((id) => ended(answers.get(id)!)) || Date.now() > deadline) break;
}

const failed: { id: string; error: string }[] = [];
const a11y: { id: string; status: FactFields['status']; count: number }[] = [];
for (const [id, story] of answers) {
  const found = story.facts[a11yResult.kind];
  if (found?.count) a11y.push({ id, status: found.status, count: found.count });
  if (story.status !== 'error') continue;
  const { test, error } = await get<Interactions>(`interactions/${id}`);
  const step = test?.steps.find((step) => step.status === 'failed');
  failed.push({ id, error: ((step?.status === 'failed' ? step.error : undefined) ?? error)?.message.split('\n').slice(0, 6).join('\n') ?? (found?.status === 'error' ? 'accessibility' : 'unknown') });
}
const isFixture = (id: string) => id.startsWith('fixture-');
const unexpected = failed.filter(({ id }) => !isFixture(id));
const notEnded = stories.filter((id) => !isFixture(id) && !ended(answers.get(id)!));
console.log(JSON.stringify({ stories: stories.length, notEnded, failed: unexpected, failedFixtures: failed.length - unexpected.length, a11y }, null, 2));
process.exitCode = unexpected.length > 0 || notEnded.length > 0 ? 1 : 0;
