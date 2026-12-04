// Runs one story page alone and prints what it reported: how the run went, its steps, what failed.
// Usage: node tools/story-run.ts <base> <story id>     e.g. http://localhost:6700/__turbobook shadcn-button--default
import { chromium } from 'playwright-core';

type Report = { turbobook?: number; type?: string; kind: string; value: any };
type Said = Window & { __said: Report[] };

const [base, storyId] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const said: Record<string, string>[] = [];
page.on('pageerror', (error) => said.push({ pageerror: error.message }));
page.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push({ [message.type()]: message.text() }));
// A page that is opened alone reports to itself.
await page.addInitScript(() => {
  const heard: Report[] = ((window as unknown as Said).__said = []);
  window.addEventListener('message', (event) => event.data?.turbobook === 2 && event.data.type === 'report' && heard.push(event.data));
});
await page.goto(`${base}/preview/${storyId}/`, { waitUntil: 'load' });
await page
  .waitForFunction(() => (window as unknown as Said).__said.some((report) => report.kind === 'core/render' && ['played', 'failed'].includes(report.value.phase)), null, { timeout: 15000 })
  .catch(() => said.push({ timeout: 'no end of the run in 15 s' }));
await page.waitForTimeout(600);
const reports = await page.evaluate(() => (window as unknown as Said).__said);
for (const { kind, value } of reports) {
  if (kind === 'core/render') console.log('render', value.phase, value.error?.message ?? '');
  if (kind === 'core/steps' && 'name' in value) console.log('  step', value.id, value.name, JSON.stringify(value.args).slice(0, 120));
  if (kind === 'core/steps' && value.status === 'failed') console.log('  FAILED', value.id, value.error?.message);
  if (kind === 'a11y/result') console.log('a11y', value.status, value.violations?.map((rule: any) => `${rule.id} (${rule.total}): ${rule.nodes.map((node: any) => node.target.join(' ')).join(' | ')}`));
}
for (const line of said) console.log(JSON.stringify(line));
await browser.close();
