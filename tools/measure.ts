// Usage: node tools/measure.ts <base> <label>    e.g. http://localhost:6700/__turbobook dev
// Loads a deep URL in system Chrome and reports, the same way the earlier router spikes did:
// what the HTML contains with JavaScript off, whether hydration was clean, the request waves,
// and the JavaScript bytes by kind.
import { mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { chromium } from 'playwright-core';

const [base, label, route = '/story/example-button--primary/controls'] = process.argv.slice(2);
const origin = new URL(base).origin;
const deep = `${base}${route}`;
const browser = await chromium.launch({ channel: 'chrome' });
type Bytes = { raw: number; gzip: number; files: number };
const out: { label: string; deep: string; noJs?: object; load?: object; managerJs?: object } = {
  label,
  deep,
};
mkdirSync('shots', { recursive: true });

// 1. JavaScript disabled: the HTML alone has to be the final manager page.
for (const scheme of ['light', 'dark'] as const) {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1440, height: 900 },
    colorScheme: scheme,
  });
  const page = await context.newPage();
  const response = await page.goto(deep);
  if (scheme === 'light') {
    const html = await response!.text();
    out.noJs = {
      htmlBytes: { raw: Buffer.byteLength(html), gzip: gzipSync(html).length },
      sidebarRows: await page.locator('#turbobook-explorer-tree .turbobook-row').allInnerTexts(),
      selected: await page.locator('.turbobook-row[aria-selected=true]').innerText(),
      toolbarButtons: await page.getByTestId('toolbar').locator('a,button').count(),
      canvasFrame: await page.locator('iframe').first().getAttribute('src'),
      panelTabs: route.includes('/docs/')
        ? undefined
        : await page.getByTestId('panel').locator('nav a').allInnerTexts(),
      panel: route.includes('/docs/')
        ? undefined
        : (
            await page
              .getByTestId('panel')
              .locator('tbody tr, [data-testid=actions]')
              .allInnerTexts()
          ).map((text) => text.replace(/\s+/g, ' ')),
      controlValues: await page
        .locator('[data-testid=controls] textarea, [data-testid=controls] [aria-pressed=true]')
        .evaluateAll((elements) =>
          elements.map((element) => (element as HTMLTextAreaElement).value ?? element.textContent),
        ),
      article: route.includes('/docs/')
        ? (await page.getByTestId('docs').innerText()).replace(/\s+/g, ' ').slice(0, 400)
        : undefined,
      title: await page.title(),
    };
  }
  await page.screenshot({ path: `shots/${label}-nojs-${scheme}.png` });
  await context.close();
}

// 2. JavaScript enabled: hydration and request waves, cold cache.
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
await cdp.send('Target.setAutoAttach', {
  autoAttach: true,
  waitForDebuggerOnStart: false,
  flatten: true,
});

type Request = {
  id: string;
  url: string;
  type?: string;
  document: string;
  initiator: string | null;
};
const requests: Request[] = [];
cdp.on('Network.requestWillBeSent', (event) => {
  // Icons inlined in the stylesheet are not requests.
  if (event.request.url.startsWith('data:')) return;
  const stack = event.initiator.stack;
  const frame = stack?.callFrames[0] ?? stack?.parent?.callFrames[0];
  requests.push({
    id: event.requestId,
    url: event.request.url,
    type: event.type,
    document: event.documentURL,
    initiator:
      event.initiator.url ?? frame?.url ?? (event.type === 'Document' ? null : event.documentURL),
  });
});
const problems: string[] = [];
page.on(
  'console',
  (message) =>
    ['error', 'warning'].includes(message.type()) &&
    problems.push(`${message.type()}: ${message.text()}`),
);
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));

await page.goto(deep);
await page.waitForFunction(() => window.__turbobookHydrated);
await page
  .locator('iframe[data-story-frame]')
  .first()
  .contentFrame()
  .locator('#turbobook-root > *')
  .first()
  .waitFor();
await page.waitForLoadState('networkidle');

/** Wave 1 is a document. A request is one wave later than the response that revealed it. */
const waveOf = new Map<string, number>();
const wave = (request: Request): number => {
  const known = waveOf.get(request.id);
  if (known !== undefined) return known;
  waveOf.set(request.id, 1);
  const parent = requests.find(
    (candidate) => candidate.url === request.initiator && candidate !== request,
  );
  const depth =
    request.type === 'Document' && request.url !== deep
      ? wave(requests.find((candidate) => candidate.url === deep)!) + 1
      : parent
        ? wave(parent) + 1
        : 1;
  waveOf.set(request.id, depth);
  return depth;
};
const short = (url: string) =>
  url
    .replace(origin, '')
    .replace(/\/Users\/[^?]*?\/turbobook/, '~')
    .replace(/\/node_modules\/\.pnpm\/[^/]+/, '/…');
const isPreview = (request: Request) =>
  request.document.includes('/preview/') || request.url.includes('/preview/');
const waves = (list: Request[]) => {
  const byWave: Record<number, string[]> = {};
  for (const request of list) (byWave[wave(request)] ??= []).push(short(request.url));
  return byWave;
};
const manager = requests.filter((request) => !isPreview(request));
const preview = requests.filter(isPreview);
out.load = {
  managerRequests: manager.length,
  managerWaves: Object.fromEntries(
    Object.entries(waves(manager)).map(([depth, urls]) => [depth, urls.length]),
  ),
  previewRequests: preview.length,
  previewWaves: Object.fromEntries(
    Object.entries(waves(preview)).map(([depth, urls]) => [depth, urls.length]),
  ),
  detail: { manager: waves(manager), preview: waves(preview) },
  recoverableHydrationErrors: await page.evaluate(() => window.__turbobookRecoverable),
  problems,
};

// 3. JavaScript bytes of the manager for this URL, by kind.
const kind = (url: string) =>
  /react-[\w-]+\.m?js|chunks\/react-/.test(url)
    ? 'react'
    : /router-[\w-]+\.m?js|chunks\/router-/.test(url)
      ? 'router'
      : /ui-[\w-]+\.m?js|chunks\/ui-/.test(url)
        ? 'ui library'
        : 'turbobook and addons';
const bytes: Record<string, Bytes> = {};
const files: object[] = [];
for (const request of manager.filter((request) => request.type === 'Script')) {
  const { body, base64Encoded } = await cdp.send('Network.getResponseBody', {
    requestId: request.id,
  });
  const buffer = Buffer.from(body, base64Encoded ? 'base64' : 'utf8');
  const entry = (bytes[kind(request.url)] ??= { raw: 0, gzip: 0, files: 0 });
  entry.raw += buffer.length;
  entry.gzip += gzipSync(buffer).length;
  entry.files++;
  files.push({ url: short(request.url), raw: buffer.length, gzip: gzipSync(buffer).length });
}
bytes.total = Object.values(bytes).reduce(
  (sum, entry) => ({
    raw: sum.raw + entry.raw,
    gzip: sum.gzip + entry.gzip,
    files: sum.files + entry.files,
  }),
  { raw: 0, gzip: 0, files: 0 },
);
out.managerJs = { ...bytes, list: files };
await page.screenshot({ path: `shots/${label}-js.png` });

console.log(JSON.stringify(out, null, 2));
await browser.close();
