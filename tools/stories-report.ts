// Every story of the project, as its server last ran it: which failed and why, and what the
// accessibility check found. It asks the API, so it works against a dev server and a static build.
// A story under `Fixture` may fail: some of them are there to. Any other story that failed, or
// that did not run, fails this check.
// Usage: node tools/stories-report.ts <base>     e.g. http://localhost:6700/__turbobook
type Row = [id: string, name: string, type: string, depth: number];
type Fact = { status?: string; count?: number };
type Failure = { message?: string };
type Story = { prepared?: unknown; status?: string; facts?: Record<string, Fact | undefined> };
type Interactions = { test?: { steps?: { status?: string; error?: Failure }[] }; error?: Failure };

const [base] = process.argv.slice(2);
const get = async <T>(address: string): Promise<T> => (await fetch(`${base}/api/${address}.json`)).json() as Promise<T>;

const rows = await get<Row[]>('sidebar');
const stories = rows.filter((row) => row[2] === 's').map((row) => row[0]);
const failed: { id: string; error: string }[] = [];
const a11y: { id: string; status?: string; count: number }[] = [];
let notRun = 0;
for (const id of stories) {
  const story = await get<Story>(`story/${id}`);
  if (!story.prepared) notRun++;
  const found = story.facts?.['a11y/result'];
  if (found?.count) a11y.push({ id, status: found.status, count: found.count });
  if (story.status !== 'error') continue;
  const { test, error }: Interactions = await get<Interactions>(`interactions/${id}`).catch(() => ({}));
  const step = test?.steps?.find((step) => step.status === 'failed');
  failed.push({ id, error: (step?.error ?? error)?.message?.split('\n').slice(0, 6).join('\n') ?? (found?.status === 'error' ? 'accessibility' : 'unknown') });
}
const unexpected = failed.filter(({ id }) => !id.startsWith('fixture-'));
console.log(JSON.stringify({ stories: stories.length, notRun, failed: unexpected, failedFixtures: failed.length - unexpected.length, a11y }, null, 2));
process.exitCode = unexpected.length > 0 || notRun > 0 ? 1 : 0;
