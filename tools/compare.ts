// The UI comparison. Captures the screens of tools/screens.ts on the real Storybook and on the
// prototype, both built from the host's stories, and says per screen what differs: a side-by-side
// picture and a short list. It is for a person to judge by; it never fails.
import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs, promisify } from 'node:util';

import pixelmatch from 'pixelmatch';
import { chromium, type Browser, type Page } from 'playwright-core';
import { PNG } from 'pngjs';
import sirv from 'sirv';

import {
  docs,
  landmarks,
  popup,
  realFrame,
  screens,
  story,
  type Action,
  type Landmark,
  type Screen,
} from './screens.ts';

type Side = 'real' | 'proto';
type Box = { x: number; y: number; w: number; h: number };
/** What `look` sees of a landmark in the page: how much of it is in view, and its first text with how that looks. */
type Seen = {
  inView: number;
  inPopup: boolean;
  text?: string;
  font?: string;
  family?: string;
  ink?: number[];
  textAt?: Box;
};
/** A landmark as it is compared: where it is, what `look` saw, and its colors as the picture has them. */
type Part = Box &
  Omit<Seen, 'ink' | 'textAt'> & { color?: string; background?: string; seen?: boolean };
type Measured = Record<string, Part | undefined>;
type Result = {
  name: string;
  file?: string;
  urls?: string;
  pixels?: string;
  lines: string[];
  notes: string[];
};

const USAGE = `pnpm compare [name…]     only the screens whose name contains one of these
  --dark                 in the dark color scheme
  --area <area>          only this part of each screen: pictures cropped to it, its landmarks only
  --proto <url>          the prototype (default: the dev server on PORT, http://localhost:6700/__turbobook/)
  --real <url>           a real Storybook that already runs (default: real/ is built and served here)
  --out <dir>            where the pictures and report.md go (default: compare-out/)`;

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, '..');
const { values: options, positionals: filters } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        dark: { type: 'boolean' },
        area: { type: 'string' },
        proto: { type: 'string' },
        real: { type: 'string' },
        out: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    return stop(`${(error as Error).message}\n\n${USAGE}`);
  }
})();
if (options.help) {
  console.log(USAGE);
  process.exit(0);
}
const out = path.resolve(options.out ?? path.join(root, 'compare-out'));
const selected = screens.filter(
  (screen) => filters.length === 0 || filters.some((filter) => screen.name.includes(filter)),
);
if (selected.length === 0)
  stop(
    `No screen has ${filters.join(' or ')} in its name. The screens:\n  ${screens.map((screen) => screen.name).join('\n  ')}`,
  );
const isArea = (name: string) => !name.includes(': ');
const areas = Object.keys(landmarks).filter(isArea);
if (options.area && !areas.includes(options.area))
  stop(`There is no area "${options.area}". The areas: ${areas.join(', ')}`);

// ---- The two sides ----

/** Builds the real Storybook from the host's stories (about a second) and serves it on a free port. */
async function serveReal() {
  // A folder of this run's own, so that two runs at once do not build over each other.
  const dir = await mkdtemp(path.join(tmpdir(), 'storybook-real-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  await promisify(execFile)('pnpm', [
    '--dir',
    path.join(root, 'real'),
    'build',
    '--output-dir',
    dir,
  ]).catch((error: { stdout: string; stderr: string }) =>
    stop(`The real Storybook did not build:\n${error.stdout}${error.stderr}`),
  );
  const server = http.createServer(sirv(dir)).unref();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return `http://localhost:${(server.address() as AddressInfo).port}/`;
}

const slash = (url: string) => (url.endsWith('/') ? url : `${url}/`);
const base = {
  real: slash(options.real ?? (await serveReal())),
  proto: slash(options.proto ?? `http://localhost:${process.env.PORT ?? 6700}/__turbobook`),
};
if (!(await fetch(base.proto).catch(() => null))?.ok) {
  stop(
    `The prototype does not answer at ${base.proto}. Start it (PORT=… pnpm dev), or pass --proto <url>.`,
  );
}

/**
 * The pages of the real Storybook that the prototype has no page for. Both read the same story
 * files, so there should be none. It is not checked the other way round: the prototype has no list to ask for.
 */
async function missingPages() {
  // The index of the real Storybook, in its own shape.
  const { entries } = (await (await fetch(new URL('index.json', base.real))).json()) as {
    entries: Record<string, { type: string; id: string }>;
  };
  const pages = Object.values(entries).map(
    ({ type, id }) => (type === 'docs' ? docs(id) : story(id)).proto,
  );
  const found = await Promise.all(
    pages.map(async (page) => (await fetch(new URL(page, base.proto))).ok),
  );
  return { count: pages.length, missing: pages.filter((_, i) => !found[i]) };
}

// ---- Capture: the same Chrome with the same settings for both sides ----

/** Runs in every frame: it has loaded, with its fonts, and if it is a story's page it shows the story, the docs or an error. */
const loaded = () => {
  const story = document.querySelector('#storybook-root, #turbobook-root');
  const shown =
    !story ||
    story.hasChildNodes() ||
    document.getElementById('storybook-docs')?.hasChildNodes() ||
    /sb-show-(errordisplay|nopreview)/.test(document.body.className);
  return document.readyState === 'complete' && document.fonts.status === 'loaded' && shown;
};

/** Waits until the page has loaded and stands still, and returns its picture: two captures in a row that are the same. */
async function settle(page: Page, notes: string[]) {
  const deadline = Date.now() + 15_000;
  const ready = async () =>
    (
      await Promise.all(page.frames().map((each) => each.evaluate(loaded).catch(() => false)))
    ).every(Boolean);
  while (!(await ready())) {
    if (Date.now() > deadline) {
      notes.push('did not finish loading in 15 seconds: a frame is still empty');
      break;
    }
    await page.waitForTimeout(100);
  }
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

/** The bar is that it reads the same, not that it is the same to the pixel: this much is not worth a line. */
const PIXELS = 2;

/** A landmark on one side: an area is found from the page, a part from its area. */
const locate = (page: Page, side: Side, name: Landmark) => {
  const find = (key: Landmark) => [landmarks[key]].flat().at(side === 'real' ? 0 : -1)!;
  const [areaName] = name.split(': ') as [Landmark];
  const area = find(areaName)(page).first();
  return name === areaName ? area : find(name)(area).first();
};

/**
 * Runs in the page. `inView`: the share of the element that is in view, not scrolled away or cut off.
 * `inPopup`: it is part of a popup. And the first text one can see in it, as it is shown, with how that text looks.
 */
const look = async (element: HTMLElement | SVGElement, popup: string): Promise<Seen> => {
  const box = element.getBoundingClientRect();
  const { intersectionRatio } = await new Promise<IntersectionObserverEntry>((resolve) =>
    new IntersectionObserver(
      ([entry], observer) => (resolve(entry), observer.disconnect()),
    ).observe(element),
  );
  const seen = { inView: intersectionRatio, inPopup: Boolean(element.closest(popup)) };
  // A text is a piece of text in the page, or what a field to type in shows: its value or its placeholder.
  const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let holder: Element | null | undefined;
  let text: string | undefined;
  for (let node: Node | null = element; node && !text; node = nodes.nextNode()) {
    const field = (node as Element).matches?.(
      'textarea, input:is(:not([type]), [type=text], [type=search], [type=number])',
    )
      ? (node as HTMLInputElement | HTMLTextAreaElement)
      : undefined;
    const candidate = field ?? (node.nodeType === Node.TEXT_NODE ? node.parentElement : undefined);
    // Text for screen readers only sits in a box of a pixel.
    const { width, height } = candidate?.getBoundingClientRect() ?? { width: 0, height: 0 };
    if (width > 1 && height > 1)
      [holder, text] = [
        candidate,
        field ? field.value || field.placeholder : (node as Text).data.trim(),
      ];
  }
  if (!text || !holder) return seen;
  const said = text;
  const style = getComputedStyle(holder);
  const shown: Record<string, () => string> = {
    uppercase: () => said.toUpperCase(),
    lowercase: () => said.toLowerCase(),
    capitalize: () => said.replace(/(?<!\p{L})\p{L}/gu, (letter) => letter.toUpperCase()),
  };
  // A canvas turns any way of writing a color into red, green, blue and alpha.
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  paint.fillStyle = style.color;
  paint.fillRect(0, 0, 1, 1);
  const at = holder.getBoundingClientRect();
  const line = (shown[style.textTransform]?.() ?? text).replace(/\s+/g, ' ');
  return {
    ...seen,
    text: line.length > 30 ? `${line.slice(0, 30)}…` : line,
    font: `${style.fontSize} ${style.fontWeight}`,
    family: style.fontFamily.split(',')[0].replaceAll('"', ''),
    ink: [...paint.getImageData(0, 0, 1, 1).data],
    // Where the text is, from the corner of the element.
    textAt: { x: at.x - box.x, y: at.y - box.y, w: at.width, h: at.height },
  };
};

/** The part of a box that is inside the picture, if it has one. */
const clip = (box: Box | undefined, png: PNG): Box | undefined => {
  if (!box) return undefined;
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const [w, h] = [Math.min(png.width, box.x + box.w) - x, Math.min(png.height, box.y + box.h) - y];
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
};

const hex = (channels: number[]) =>
  `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

/** The color most of a box has in the picture. That is its background as one sees it, however it is painted. */
function backgroundOf(png: PNG, box: Box) {
  const counts = new Map<number, number>();
  let most = -1;
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      const i = (y * png.width + x) * 4;
      const color = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
      const count = (counts.get(color) ?? 0) + 1;
      counts.set(color, count);
      if (most === -1 || count > counts.get(most)!) most = color;
    }
  }
  return [most >> 16, (most >> 8) & 255, most & 255];
}

/** Every landmark that is on the page: its box, its background, and its first text with how that looks. */
async function measure(page: Page, side: Side, png: PNG) {
  const measured = await Promise.all(
    (Object.keys(landmarks) as Landmark[]).map(
      async (name): Promise<[string, Part | undefined]> => {
        const target = locate(page, side, name);
        try {
          if (!(await target.isVisible())) return [name, undefined];
          const [bounds, { ink, textAt, ...seen }] = await Promise.all([
            target.boundingBox(),
            target.evaluate(look, popup),
          ]);
          const round = ({
            x,
            y,
            width,
            height,
          }: {
            x: number;
            y: number;
            width: number;
            height: number;
          }): Box => ({
            x: Math.round(x),
            y: Math.round(y),
            w: Math.round(width),
            h: Math.round(height),
          });
          if (!bounds) return [name, undefined];
          const box = round(bounds);
          // Colors are read from the picture, so a part has them when all of it is in view.
          const whole = seen.inView > 0.99 && clip(box, png);
          const background = whole && backgroundOf(png, whole);
          // The text lies over what is behind it, where it is: a label can sit on a pill of its own.
          const behind =
            whole &&
            textAt &&
            clip(
              round({
                x: bounds.x + textAt.x,
                y: bounds.y + textAt.y,
                width: textAt.w,
                height: textAt.h,
              }),
              png,
            );
          const color =
            behind &&
            hex(
              backgroundOf(png, behind).map(
                (channel, i) => (ink![i] * ink![3] + channel * (255 - ink![3])) / 255,
              ),
            );
          return [
            name,
            {
              ...box,
              ...seen,
              color: color || undefined,
              background: background ? hex(background) : undefined,
            },
          ];
        } catch {
          return [name, undefined];
        }
      },
    ),
  );
  const all: Measured = Object.fromEntries(measured);
  // A part is seen when some of it is in view and no popup lies over it: a popup is on top of the rest of the page.
  const over = all.popup;
  const overlap = (a: Box, b: Box) =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > PIXELS &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > PIXELS;
  for (const part of Object.values(all)) {
    if (part) part.seen = part.inView > 0 && !(over && !part.inPopup && overlap(part, over));
  }
  return all;
}

async function capture(browser: Browser, side: Side, screen: Screen) {
  const context = await browser.newContext({
    viewport: { width: screen.width ?? 1440, height: screen.height ?? 900 },
    deviceScaleFactor: 1,
    colorScheme: options.dark ? 'dark' : 'light',
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
  });
  // Nothing from outside the two sides: no version check, no news, no telemetry.
  const hosts = [new URL(base.real).hostname, new URL(base.proto).hostname];
  await context.route(
    (url) => !hosts.includes(url.hostname),
    (route) => route.abort(),
  );
  const page = await context.newPage();
  const notes: string[] = [];
  page.on('pageerror', (error) =>
    notes.push(`page error: ${error.message.split('\n')[0].slice(0, 160)}`),
  );
  try {
    await page.goto(new URL(screen[side], base[side]).href, { waitUntil: 'load', timeout: 30_000 });
    // The real manager draws itself after the load event. Its frame, with its own page in it, is the sign that it has.
    if (side === 'real')
      await page
        .frameLocator(realFrame)
        .locator('#storybook-root')
        .waitFor({ state: 'attached', timeout: 10_000 })
        .catch(() => {});
    let shot = await settle(page, notes);
    for (const step of screen.steps ?? []) {
      const [[action, target]] = Object.entries(step) as [[string, string]];
      try {
        if ('press' in step) await page.keyboard.press(step.press);
        else if ('fill' in step)
          await locate(page, side, step.fill).fill(step.with, { timeout: 2000 });
        else await locate(page, side, target as Landmark)[action as Action]({ timeout: 2000 });
      } catch {
        notes.push(`could not ${action} "${target}"`);
      }
      shot = await settle(page, notes);
    }
    const png = PNG.sync.read(shot);
    return { png, measured: await measure(page, side, png), notes: [...new Set(notes)] };
  } finally {
    await context.close();
  }
}

// ---- Compare ----

/** Two colors that nobody can tell apart, or that cannot be compared because one of the parts is not wholly in the picture. */
const sameColor = (a: string | undefined, b: string | undefined) =>
  !a ||
  !b ||
  [1, 3, 5].every(
    (i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 2,
  );

const quote = (text: string | undefined) => (text ? `"${text}"` : 'none');

const NOT_FOUND = 'not found in the prototype: ';
const ONLY_FOUND = 'found only in the prototype: ';

/** What differs between the landmarks of the two sides, as lines a person can read. */
function compareLandmarks(real: Measured, proto: Measured) {
  const names = Object.keys(landmarks).filter(
    (name) => !options.area || name === options.area || name.startsWith(`${options.area}: `),
  );
  const lines: string[] = [];
  for (const name of names.filter((each) => real[each] && proto[each])) {
    const a = real[name]!;
    const b = proto[name]!;
    // A part that is not seen on a side is not in that side's picture, so there is nothing to compare.
    if (!isArea(name) && !(a.seen && b.seen)) continue;
    const differs: (keyof Part)[] = (['x', 'y', 'w', 'h'] as const).filter(
      (key) => Math.abs(a[key] - b[key]) > PIXELS,
    );
    if (!sameColor(a.background, b.background)) differs.push('background');
    // An area holds other parts, and their text is theirs. A part's text is the first one can see in it,
    // and how it looks is compared when both sides show the same text there.
    const sameText = !isArea(name) && a.text === b.text;
    if (sameText && a.text)
      differs.push(
        ...(['font', 'family'] as const).filter((key) => a[key] !== b[key]),
        ...(sameColor(a.color, b.color) ? [] : (['color'] as const)),
      );
    const said = differs.map((key) => `${key} ${a[key]} → ${b[key]}`);
    if (!isArea(name) && !sameText) said.push(`first text ${quote(a.text)} → ${quote(b.text)}`);
    if (said.length > 0) lines.push(`${name}: ${said.join(', ')}`);
  }
  // "Not found" is what the locator says. The part may be there under another role or name.
  const notFound = names
    .filter((name) => real[name] && !proto[name])
    .map((name) => `${NOT_FOUND}${name}`);
  const onlyFound = names
    .filter((name) => !real[name] && proto[name])
    .map((name) => `${ONLY_FOUND}${name}`);
  return [...notFound, ...onlyFound, ...lines];
}

/** For reading: the parts that were not found on one line, and those found on one side only on another. */
const fold = (lines: string[]) =>
  [NOT_FOUND, ONLY_FOUND]
    .map((start): [string, string[]] => [
      start,
      lines.filter((line) => line.startsWith(start)).map((line) => line.slice(start.length)),
    ])
    .filter(([, parts]) => parts.length > 0)
    .map(([start, parts]) => `${start}${parts.join(' · ')}`)
    .concat(lines.filter((line) => !line.startsWith(NOT_FOUND) && !line.startsWith(ONLY_FOUND)));

const whole = (png: PNG): Box => ({ x: 0, y: 0, w: png.width, h: png.height });
const crop = (png: PNG, box: Box) => {
  const part = new PNG({ width: box.w, height: box.h });
  PNG.bitblt(png, part, box.x, box.y, box.w, box.h, 0, 0);
  return part;
};

/** The share of a box, at the same place in both pictures, whose pixels differ to the eye. A rough number: it says where to look, not how alike the two are. */
const differing = (real: PNG, proto: PNG, box: Box) =>
  (pixelmatch(crop(real, box).data, crop(proto, box).data, undefined, box.w, box.h) /
    (box.w * box.h)) *
  100;

/** One picture: the real Storybook on the left, the prototype on the right. */
function sideBySide(real: PNG, realBox: Box, proto: PNG, protoBox: Box) {
  const gap = 16;
  const side = new PNG({
    width: realBox.w + gap + protoBox.w,
    height: Math.max(realBox.h, protoBox.h),
  });
  for (let i = 0; i < side.data.length; i += 4) side.data.set([255, 0, 128, 255], i);
  PNG.bitblt(real, side, realBox.x, realBox.y, realBox.w, realBox.h, 0, 0);
  PNG.bitblt(proto, side, protoBox.x, protoBox.y, protoBox.w, protoBox.h, realBox.w + gap, 0);
  return PNG.sync.write(side);
}

const percent = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;

async function compareScreen(browser: Browser, screen: Screen): Promise<Result> {
  const [real, proto] = await Promise.all(
    (['real', 'proto'] as const).map((side) => capture(browser, side, screen)),
  );

  // With --area, the picture and the pixel score are of that area, where both sides show it.
  const area = options.area;
  const areaBoxes = area
    ? [clip(real.measured[area], real.png), clip(proto.measured[area], proto.png)]
    : undefined;
  const cropped = areaBoxes?.every(Boolean);
  const [realBox, protoBox] = cropped ? (areaBoxes as Box[]) : [whole(real.png), whole(proto.png)];
  const notes = [
    ...real.notes.map((note) => `real: ${note}`),
    ...proto.notes.map((note) => `prototype: ${note}`),
  ];
  if (area && !cropped)
    notes.push(
      `no "${area}" on ${areaBoxes?.[0] ? 'the prototype' : 'the real Storybook'} here, so this is the whole screen`,
    );

  // Pixel scores, of the place a part has on the real side: the whole, and without --area each area.
  const scored = cropped
    ? []
    : areas.flatMap((name): [string, Box][] =>
        [clip(real.measured[name], real.png)].flatMap((box) => (box ? [[name, box]] : [])),
      );
  const scores = [
    `${percent(differing(real.png, proto.png, realBox))} of ${cropped ? `the ${area}` : 'the screen'}`,
    ...scored.map(([name, box]) => `${name} ${percent(differing(real.png, proto.png, box))}`),
  ];

  const file = `${screen.name}${options.dark ? '.dark' : ''}${cropped ? `.${area}` : ''}.png`;
  await writeFile(path.join(out, file), sideBySide(real.png, realBox, proto.png, protoBox));
  return {
    name: screen.name,
    file,
    urls: `real \`${screen.real}\` · prototype \`${screen.proto}\``,
    pixels: `pixels that differ: ${scores.join(' · ')}`,
    lines: compareLandmarks(real.measured, proto.measured),
    notes,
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
const results: Result[] = [];
const queue = [...selected.entries()];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next; (next = queue.shift());) {
      const [index, screen] = next;
      results[index] = await compareScreen(browser, screen).catch((error) => ({
        name: screen.name,
        lines: [],
        notes: [`could not be captured: ${String(error).split('\n')[0]}`],
      }));
      process.stdout.write('.');
    }
  }),
);
await browser.close();

// A line is given on the first screen that has it. After that a screen only counts it, so that its list is what is new there.
// A note is about the capture of one screen, so it is always given there.
const given = new Set<string>();
const list = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n');
const sections = results.map(({ name, file, urls, pixels, lines, notes }) => {
  const fresh = lines.filter((line) => !given.has(line));
  for (const line of lines) given.add(line);
  const repeated = lines.length - fresh.length;
  const items = [
    ...(pixels ? [pixels] : []),
    ...fold(fresh),
    ...(repeated > 0 ? [`and ${repeated} more, given at a screen above`] : []),
    ...notes,
  ];
  return [`## ${name}`, ...(file ? [`![${name}](${file})`, urls] : []), list(items)].join('\n\n');
});

const report = [
  `# UI comparison${options.area ? `: ${options.area}` : ''}`,
  `Real Storybook on the left, prototype on the right. ${options.dark ? 'Dark' : 'Light'} color scheme. A line gives the real value first: \`real → prototype\`. Positions and sizes are in pixels, and a difference of ${PIXELS} or less is left out.`,
  stories,
  ...sections,
].join('\n\n');
await writeFile(path.join(out, 'report.md'), `${report}\n`);
// The same text for the terminal, with the path of each picture in place of the picture.
console.log(
  `\n\n${report.replace(/^!\[.*\]\((.*)\)$/gm, (_, file: string) => path.join(out, file))}\n\n${results.length} screens. Report: ${path.join(out, 'report.md')}`,
);
