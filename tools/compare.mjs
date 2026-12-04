// The UI comparison. Captures the screens of tools/screens.mjs on the real Storybook and on the
// prototype, both built from the host's stories, and says per screen what differs: side-by-side
// images, and a short list. It is for a person to judge by; it never fails.
//
//   pnpm compare [name…]        only the screens whose name contains one of these
//     --dark                    in the dark color scheme
//     --area <landmark>         only this part of each screen: images cropped to it, its landmarks only
//     --proto <url>             the prototype (default: the dev server on PORT, http://localhost:6700/__storybook/)
//     --real <url>              a real Storybook that already runs (default: real/ is built and served here)
//     --out <dir>               where the images and report.md go (default: compare-out/)
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { parseArgs, promisify } from 'node:util';

import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import sirv from 'sirv';

import { frame, landmarks, screens } from './screens.mjs';

const root = path.resolve(import.meta.dirname, '..');
const { values: options, positionals: filters } = parseArgs({
  allowPositionals: true,
  options: { dark: { type: 'boolean' }, area: { type: 'string' }, proto: { type: 'string' }, real: { type: 'string' }, out: { type: 'string' } },
});
const out = path.resolve(options.out ?? path.join(root, 'compare-out'));
const selected = screens.filter((screen) => filters.length === 0 || filters.some((filter) => screen.name.includes(filter)));
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
if (selected.length === 0) stop(`No screen has ${filters.join(' or ')} in its name. The screens:\n  ${screens.map((screen) => screen.name).join('\n  ')}`);
const isArea = (name) => !name.includes(': ');
const areas = Object.keys(landmarks).filter(isArea);
if (options.area && !areas.includes(options.area)) stop(`There is no area "${options.area}". The areas: ${areas.join(', ')}`);

// ---- The two sides ----

/** Builds the real Storybook from the host's stories (about a second) and serves it on a free port. */
async function serveReal() {
  await promisify(execFile)('pnpm', ['--dir', path.join(root, 'real'), 'build']).catch((error) => stop(`The real Storybook did not build:\n${error.stdout}${error.stderr}`));
  const server = http.createServer(sirv(path.join(root, 'real/storybook-static'))).unref();
  await new Promise((resolve) => server.listen(0, resolve));
  return `http://localhost:${server.address().port}/`;
}

const slash = (url) => (url.endsWith('/') ? url : `${url}/`);
const base = {
  real: slash(options.real ?? (await serveReal())),
  proto: slash(options.proto ?? `http://localhost:${process.env.PORT ?? 6700}/__storybook`),
};
if (!(await fetch(base.proto).catch(() => null))?.ok) {
  stop(`The prototype does not answer at ${base.proto}. Start it (PORT=… pnpm dev), or pass --proto <url>.`);
}

/** The pages of the real Storybook that the prototype has no page for. Both read the same story files, so there should be none. */
async function missingPages() {
  const { entries } = await (await fetch(new URL('index.json', base.real))).json();
  const pages = Object.values(entries).map(({ type, id }) => `${type}/${id}`);
  const found = await Promise.all(pages.map(async (page) => (await fetch(new URL(page, base.proto))).ok));
  return { count: pages.length, missing: pages.filter((_, i) => !found[i]) };
}

// ---- Capture: the same pinned browser for both sides ----

/** Runs in every frame: it has loaded, with its fonts, and if it is a story's page it shows the story, the docs or an error. */
const loaded = () => {
  const story = document.getElementById('storybook-root');
  const shown = !story || story.childElementCount > 0 || document.getElementById('storybook-docs')?.childElementCount > 0 || /sb-show-(errordisplay|nopreview)/.test(document.body.className);
  return location.href !== 'about:blank' && document.readyState === 'complete' && document.fonts.status === 'loaded' && shown;
};

/** Waits until the page stands still, and returns its picture: two captures in a row that are the same. */
async function settle(page, notes) {
  const deadline = Date.now() + 15_000;
  const ready = async () => (await Promise.all(page.frames().map((each) => each.evaluate(loaded).catch(() => false)))).every(Boolean);
  while (!(await ready()) && Date.now() < deadline) await page.waitForTimeout(100);
  let shot = await page.screenshot({ animations: 'disabled' });
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(250);
    const next = await page.screenshot({ animations: 'disabled' });
    if (next.equals(shot)) return next;
    shot = next;
  }
  notes.push('the screen kept changing, so this capture is one moment of it');
  return shot;
}

/** A landmark on one side: an area from the page, a part from its area. */
const locate = (page, side, name) => {
  const find = (key) => [landmarks[key]].flat().at(side === 'real' ? 0 : -1);
  const story = page.frameLocator(frame[side]).first();
  const [areaName] = name.split(': ');
  const area = find(areaName)(page, story).first();
  return name === areaName ? area : find(name)(area, story).first();
};

/** Runs in the page: the element's background and how its first text looks, with colors as they end up on screen. */
const readStyle = (element) => {
  // A canvas does the blending: every background from the page down to the element, then the text color on top.
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const fill = (color) => {
    paint.fillStyle = color;
    paint.fillRect(0, 0, 1, 1);
    return `#${[...paint.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  };
  const ancestors = [];
  for (let each = element; each; each = each.parentElement) ancestors.unshift(each);
  fill('#fff');
  const background = ancestors.map((each) => fill(getComputedStyle(each).backgroundColor)).at(-1);

  // The first text one can see. Text for screen readers only sits in a box of a pixel.
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let text = element.matches('input, textarea') ? element : undefined;
  while (!text && texts.nextNode()) {
    const { width, height } = texts.currentNode.parentElement.getBoundingClientRect();
    if (texts.currentNode.data.trim() && width > 1 && height > 1) text = texts.currentNode.parentElement;
  }
  if (!text) return { background };
  const style = getComputedStyle(text);
  return { background, font: `${style.fontSize}/${style.lineHeight} ${style.fontWeight}`, family: style.fontFamily.split(',')[0].replaceAll('"', ''), color: fill(style.color) };
};

/** Every landmark that is on the page: its box and its text style. */
async function measure(page, side) {
  const measured = await Promise.all(
    Object.keys(landmarks).map(async (name) => {
      const target = locate(page, side, name);
      try {
        if (!(await target.isVisible())) return [name, undefined];
        const [box, style] = await Promise.all([target.boundingBox(), target.evaluate(readStyle)]);
        return [name, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height), ...style }];
      } catch {
        return [name, undefined];
      }
    }),
  );
  return Object.fromEntries(measured);
}

async function capture(browser, side, screen) {
  const spec = typeof screen[side] === 'string' ? { url: screen[side] } : screen[side];
  const context = await browser.newContext({
    viewport: { width: screen.width ?? 1440, height: screen.height ?? 900 },
    deviceScaleFactor: 1,
    colorScheme: options.dark ? 'dark' : 'light',
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
  });
  // Nothing from outside: no version check, no news, no telemetry.
  await context.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort());
  if (spec.storage) {
    await context.addInitScript((entries) => {
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    }, spec.storage);
  }
  const page = await context.newPage();
  const notes = [];
  page.on('pageerror', (error) => notes.push(`page error: ${error.message.split('\n')[0].slice(0, 160)}`));
  try {
    await page.goto(new URL(spec.url, base[side]).href, { waitUntil: 'load', timeout: 30_000 });
    // The real manager draws itself after the load event. Its story frame is the sign that it has.
    if (side === 'real') await page.locator(frame.real).waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {});
    let shot = await settle(page, notes);
    for (const step of screen.steps ?? []) {
      const [[verb, name]] = Object.entries(step);
      try {
        if (verb === 'press') await page.keyboard.press(name);
        else if (verb === 'fill') await locate(page, side, name).fill(step.with, { timeout: 2000 });
        else await locate(page, side, name)[verb]({ timeout: 2000 });
      } catch {
        notes.push(`could not ${verb} "${name}"`);
      }
      shot = await settle(page, notes);
    }
    return { png: PNG.sync.read(shot), measured: await measure(page, side), notes: [...new Set(notes)] };
  } finally {
    await context.close();
  }
}

// ---- Compare ----

/** Two colors that nobody can tell apart: a rounding step away from each other. */
const near = (a, b) => a === b || (a && b && [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 2));

/** What differs between the landmarks of the two sides, as lines a person can read. */
function compareLandmarks(real, proto) {
  const names = Object.keys(landmarks).filter((name) => !options.area || name === options.area || name.startsWith(`${options.area}: `));
  const lines = [];
  for (const name of names.filter((each) => real[each] && proto[each])) {
    const a = real[name];
    const b = proto[name];
    // An area holds other parts, and their text is theirs.
    const differs = [
      ...['x', 'y', 'w', 'h'].filter((key) => a[key] !== b[key]),
      ...(isArea(name) ? [] : ['font', 'family'].filter((key) => a[key] !== b[key])),
      ...(isArea(name) ? ['background'] : ['color', 'background']).filter((key) => !near(a[key], b[key])),
    ];
    if (differs.length > 0) lines.push(`${name}: ${differs.map((key) => `${key} ${a[key] ?? 'none'} → ${b[key] ?? 'none'}`).join(', ')}`);
  }
  const missing = names.filter((name) => real[name] && !proto[name]).map((name) => `${MISSING}${name}`);
  const extra = names.filter((name) => !real[name] && proto[name]).map((name) => `${EXTRA}${name}`);
  return [...missing, ...extra, ...lines];
}

const MISSING = 'missing in the prototype: ';
const EXTRA = 'only in the prototype: ';
/** For reading: the parts that are missing on one line, and those that are extra on another. */
const fold = (lines) =>
  [MISSING, EXTRA]
    .map((start) => [start, lines.filter((line) => line.startsWith(start)).map((line) => line.slice(start.length))])
    .filter(([, parts]) => parts.length > 0)
    .map(([start, parts]) => `${start}${parts.join(' · ')}`)
    .concat(lines.filter((line) => !line.startsWith(MISSING) && !line.startsWith(EXTRA)));

/** The part of a landmark's box that is inside the picture, if it has one. */
const clip = (box, png) => {
  if (!box) return undefined;
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const [w, h] = [Math.min(png.width, box.x + box.w) - x, Math.min(png.height, box.y + box.h) - y];
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
};
const whole = (png) => ({ x: 0, y: 0, w: png.width, h: png.height });
const crop = (png, box) => {
  const part = new PNG({ width: box.w, height: box.h });
  PNG.bitblt(png, part, box.x, box.y, box.w, box.h, 0, 0);
  return part;
};

/** The share of a box, at the same place in both pictures, whose pixels differ to the eye. */
const differing = (real, proto, box) => (pixelmatch(crop(real, box).data, crop(proto, box).data, undefined, box.w, box.h) / (box.w * box.h)) * 100;

/** One picture: the real Storybook on the left, the prototype on the right. */
function sideBySide(real, realBox, proto, protoBox) {
  const gap = 16;
  const side = new PNG({ width: realBox.w + gap + protoBox.w, height: Math.max(realBox.h, protoBox.h) });
  for (let i = 0; i < side.data.length; i += 4) side.data.set([255, 0, 128, 255], i);
  PNG.bitblt(real, side, realBox.x, realBox.y, realBox.w, realBox.h, 0, 0);
  PNG.bitblt(proto, side, protoBox.x, protoBox.y, protoBox.w, protoBox.h, realBox.w + gap, 0);
  return PNG.sync.write(side);
}

const percent = (value) => `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;

async function compareScreen(browser, screen) {
  const [real, proto] = await Promise.all(['real', 'proto'].map((side) => capture(browser, side, screen)));

  // With --area, the picture and the pixel score are of that area, where both sides show it.
  const area = options.area;
  const areaBoxes = area && [clip(real.measured[area], real.png), clip(proto.measured[area], proto.png)];
  const cropped = areaBoxes?.every(Boolean);
  const [realBox, protoBox] = cropped ? areaBoxes : [whole(real.png), whole(proto.png)];
  const notes = [...real.notes.map((note) => `real: ${note}`), ...proto.notes.map((note) => `prototype: ${note}`)];
  if (area && !cropped) notes.push(`no "${area}" on ${areaBoxes[0] ? 'the prototype' : 'the real Storybook'} here, so this is the whole screen`);

  // Pixel scores, of the place a part has on the real side: the whole, and without --area each area.
  const scored = cropped ? [] : areas.map((name) => [name, clip(real.measured[name], real.png)]).filter(([, box]) => box);
  const scores = [`${percent(differing(real.png, proto.png, realBox))} of ${cropped ? `the ${area}` : 'the screen'}`, ...scored.map(([name, box]) => `${name} ${percent(differing(real.png, proto.png, box))}`)];

  const file = `${screen.name}${options.dark ? '.dark' : ''}${cropped ? `.${area}` : ''}.png`;
  await writeFile(path.join(out, file), sideBySide(real.png, realBox, proto.png, protoBox));
  return {
    name: screen.name,
    file,
    urls: `real \`${screen.real.url ?? screen.real}\` · prototype \`${screen.proto.url ?? screen.proto}\``,
    pixels: `pixels that differ: ${scores.join(' · ')}`,
    lines: [...compareLandmarks(real.measured, proto.measured), ...notes],
  };
}

// ---- Run ----

await mkdir(out, { recursive: true });
const pages = await missingPages();
const stories =
  pages.missing.length === 0
    ? `The prototype has a page for each of the ${pages.count} stories and docs pages of the real Storybook.`
    : `The prototype has no page for ${pages.missing.length} of the ${pages.count} stories and docs pages of the real Storybook: ${pages.missing.join(', ')}`;

const browser = await chromium.launch({ channel: 'chrome' });
const results = [];
const queue = [...selected.entries()];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next; (next = queue.shift()); ) {
      const [index, screen] = next;
      results[index] = await compareScreen(browser, screen).catch((error) => ({ name: screen.name, lines: [`could not be captured: ${String(error).split('\n')[0]}`] }));
      process.stdout.write('.');
    }
  }),
);
await browser.close();

// In a run of many screens, what is the same on most of them is said once, so that each screen's list is what is particular to it.
const counts = new Map();
for (const line of results.flatMap((result) => result.lines)) counts.set(line, (counts.get(line) ?? 0) + 1);
const common = results.length < 5 ? [] : [...counts].filter(([, count]) => count > results.length / 2).map(([line]) => line);

const list = (lines) => lines.map((line) => `- ${line}`).join('\n');
const report = [
  `# UI comparison${options.area ? `: ${options.area}` : ''}`,
  `Real Storybook on the left, prototype on the right. ${options.dark ? 'Dark' : 'Light'} color scheme. A line gives the real value first: \`real → prototype\`. Positions and sizes are in pixels.`,
  stories,
  ...(common.length > 0 ? [`## On more than half of these ${results.length} screens\n\nSaid once here, and left out of the lists below.\n\n${list(fold(common))}`] : []),
  ...results.map(({ name, file, urls, pixels, lines }) =>
    [`## ${name}`, ...(file ? [`![${name}](${file})`, urls] : []), list([...(pixels ? [pixels] : []), ...fold(lines.filter((line) => !common.includes(line)))])].join('\n\n'),
  ),
].join('\n\n');
await writeFile(path.join(out, 'report.md'), `${report}\n`);
// The same text for the terminal, with the path of each picture in place of the picture.
console.log(`\n\n${report.replace(/^!\[.*\]\((.*)\)$/gm, (_, file) => path.join(out, file))}\n\n${results.length} screens. Report: ${path.join(out, 'report.md')}`);
