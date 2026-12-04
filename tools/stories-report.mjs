// Every story of a Storybook, as its server last ran it: which failed and why, and what the
// accessibility check found. It asks the API, so it works against a dev server and a static build.
// Usage: node tools/stories-report.mjs <base>     e.g. http://localhost:6780/__turbobook
const [base] = process.argv.slice(2);
const get = async (address) => (await fetch(`${base}/api/${address}.json`)).json();

const rows = await get('sidebar');
const stories = rows.filter((row) => row[2] === 's').map((row) => row[0]);
const failed = [];
const a11y = [];
let notRun = 0;
for (const id of stories) {
  const story = await get(`story/${id}`);
  if (!story.prepared) notRun++;
  const found = story.facts?.['a11y/result'];
  if (found?.count) a11y.push({ id, status: found.status, count: found.count });
  if (story.status !== 'error') continue;
  const { test, error } = await get(`interactions/${id}`).catch(() => ({}));
  const step = test?.steps?.find((step) => step.status === 'failed');
  failed.push({ id, error: (step?.error ?? error)?.message?.split('\n').slice(0, 6).join('\n') ?? (found?.status === 'error' ? 'accessibility' : 'unknown') });
}
console.log(JSON.stringify({ stories: stories.length, notRun, failed, a11y }, null, 2));
process.exitCode = failed.length > 0 || notRun > 0 ? 1 : 0;
