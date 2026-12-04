// Draws the README's diagrams as SVG files, one for GitHub's light theme and one for its dark theme.
// The diagrams themselves are in `diagrams.ts`, as data. After a change there:
//
//     pnpm node docs/diagrams/draw.ts
//
// They are drawn for a phone: 400 units wide, so on a phone a unit is about a pixel and the text
// stays near 12 px. A step's words are a full line above its arrow, not a label squeezed between two lanes.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  diagrams,
  type Colour,
  type Diagram,
  type Lanes,
  type Picture,
  type Timeline,
} from './diagrams.ts';

const W = 400;
const PAD = 12;
const SANS = `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`;

// GitHub's own colours (Primer), so a diagram sits in the page like the text around it. `brand` is the pink of the logo.
const THEMES = {
  light: {
    card: '#f6f8fa',
    border: '#d1d9e0',
    text: '#1f2328',
    muted: '#59636e',
    line: '#c8d1da',
    server: '#1a7f37',
    manager: '#0969da',
    page: '#8250df',
    other: '#59636e',
    good: '#1a7f37',
    brand: '#e0306e',
  },
  dark: {
    card: '#151b23',
    border: '#3d444d',
    text: '#f0f6fc',
    muted: '#9198a1',
    line: '#3d444d',
    server: '#3fb950',
    manager: '#4493f8',
    page: '#ab7df8',
    other: '#9198a1',
    good: '#3fb950',
    brand: '#ff4785',
  },
} satisfies Record<string, Record<Colour | 'card' | 'border' | 'text' | 'muted' | 'line', string>>;
type Theme = keyof typeof THEMES;

type Piece = { code: boolean; text: string };
type TextOptions = {
  size?: number;
  fill?: string;
  weight?: number;
  anchor?: 'start' | 'middle' | 'end';
  haloed?: boolean;
};

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Text with `code` in it, as pieces. */
const pieces = (text: string): Piece[] =>
  text
    .split(/(`[^`]+`)/)
    .filter(Boolean)
    .map((piece) =>
      piece.startsWith('`')
        ? { code: true, text: piece.slice(1, -1) }
        : { code: false, text: piece },
    );
/** How wide a piece is drawn, near enough: there is no font to measure with, so a line is given room to spare. */
const widthOf = (piece: Piece, size: number) =>
  piece.text.length * size * (piece.code ? 0.61 : 0.54);

/** Breaks text into lines that fit `width`. Code is not broken inside a word. */
function wrap(text: string, width: number, size: number): Piece[][] {
  const words = pieces(text).flatMap((piece) =>
    piece.text.split(/(?<= )/).map((word) => ({ code: piece.code, text: word })),
  );
  const lines: Piece[][] = [[]];
  let used = 0;
  for (const word of words) {
    const w = widthOf(word, size);
    if (used + w > width && lines.at(-1)!.length > 0) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1)!.push(word);
    used += w;
  }
  return lines;
}

function draw(spec: Diagram, theme: Theme): string {
  const t = THEMES[theme];
  const out: string[] = [];
  /** The card's colour around the text, so a line behind it does not run through the letters. */
  const halo = `paint-order="stroke" stroke="${t.card}" stroke-width="5" stroke-linejoin="round"`;
  const line = (
    words: Piece[],
    x: number,
    y: number,
    { size = 13, fill = t.text, weight = 400, anchor = 'start', haloed = false }: TextOptions = {},
  ) => {
    const spans = words
      .map(
        (word) =>
          `<tspan${word.code ? ` font-family="${MONO}" font-size="${size - 1}"` : ''}>${escape(word.text)}</tspan>`,
      )
      .join('');
    out.push(
      `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" xml:space="preserve" ${haloed ? halo : ''}>${spans}</text>`,
    );
  };
  const text = (words: string, x: number, y: number, options?: TextOptions) =>
    line(pieces(words), x, y, options);
  /** A number in a filled circle: the same number names the same wire wherever it is drawn. */
  const badge = (n: number | string, x: number, y: number, fill: string) => {
    out.push(
      `<circle cx="${x}" cy="${y}" r="9" fill="${fill}" stroke="${t.card}" stroke-width="2"/>`,
    );
    out.push(
      `<text x="${x}" y="${y + 4}" font-size="11.5" font-weight="700" fill="${t.card}" text-anchor="middle">${n}</text>`,
    );
  };

  let y = PAD;

  // The title of the card, and under it what the picture is of.
  if (spec.title) {
    text(spec.title, PAD, y + 15, { size: 14.5, weight: 600 });
    y += 22;
    for (const words of spec.subtitle ? wrap(spec.subtitle, W - 2 * PAD, 12.5) : []) {
      line(words, PAD, y + 12, { size: 12.5, fill: t.muted });
      y += 16;
    }
    y += 10;
  }

  if (spec.type === 'picture') picture(spec);
  else if (spec.type === 'timeline') timeline(spec);
  else lanes(spec);

  // What to take from it, under the picture.
  if (spec.foot) {
    y += 6;
    for (const words of wrap(spec.foot, W - 2 * PAD, 12.5)) {
      line(words, PAD, y + 12, { size: 12.5 });
      y += 16;
    }
  }
  const H = Math.round(y + PAD - 4);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${SANS}" role="img">
<title>${escape(spec.alt)}</title>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="${t.card}" stroke="${t.border}"/>
${out.join('\n')}
</svg>
`;

  /** A picture laid out by hand: boxes and the arrows between them, at the places the data gives. */
  function picture(spec: Picture) {
    for (const box of spec.boxes) {
      const c = t[box.colour];
      out.push(
        `<rect x="${box.x}" y="${y + box.y}" width="${box.w}" height="${box.h}" rx="8" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-opacity="0.6"${box.dashed ? ' stroke-dasharray="5 4"' : ''}/>`,
      );
      text(box.name, box.x + 12, y + box.y + 22, { size: 14.5, weight: 700, fill: c });
      box.lines.forEach((words, i) =>
        text(words, box.x + 12, y + box.y + 40 + i * 16, { size: 12.5 }),
      );
    }
    for (const arrow of spec.arrows) {
      const c = t[arrow.colour];
      const [ax, ay, bx, by] = [arrow.from[0], y + arrow.from[1], arrow.to[0], y + arrow.to[1]];
      const length = Math.hypot(bx - ax, by - ay);
      const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
      // The line ends where the arrowhead begins.
      out.push(
        `<line x1="${ax}" y1="${ay}" x2="${bx - ux * 8}" y2="${by - uy * 8}" stroke="${c}" stroke-width="2"${arrow.dashed ? ' stroke-dasharray="5 4"' : ''}/>`,
      );
      out.push(
        `<polygon points="${bx},${by} ${bx - ux * 10 - uy * 5},${by - uy * 10 + ux * 5} ${bx - ux * 10 + uy * 5},${by - uy * 10 - ux * 5}" fill="${c}"/>`,
      );
      const [mx, my] = [(ax + bx) / 2, (ay + by) / 2 - 3];
      if (arrow.wire) badge(arrow.wire, mx, my, c);
      const side = arrow.side ?? 'right';
      const first = my + 4 - ((arrow.label.length - 1) * 15) / 2;
      arrow.label.forEach((words, i) =>
        text(words, side === 'right' ? mx + 15 : mx - 15, first + i * 15, {
          size: 12.5,
          weight: i === 0 ? 600 : 400,
          fill: i === 0 ? t.text : t.muted,
          anchor: side === 'right' ? 'start' : 'end',
        }),
      );
    }
    y += spec.height;
  }

  /** Moments on one axis of time, a row per side: how far apart they are is the point. */
  function timeline(spec: Timeline) {
    const max =
      Math.ceil(Math.max(...spec.rows.flatMap((row) => row.marks.map((mark) => mark.at))) / 100) *
      100;
    const [x0, x1] = [PAD + 4, W - PAD - 62];
    const x = (ms: number) => x0 + (ms / max) * (x1 - x0);
    const top = y;
    const grid = out.length;
    for (const row of spec.rows) {
      const c = t[row.colour];
      const end = Math.max(...row.marks.map((mark) => mark.at));
      text(row.name, x0, y + 13, { size: 13.5, weight: 600 });
      y += 44;
      out.push(
        `<rect x="${x0}" y="${y - 5}" width="${x(end) - x0}" height="10" rx="5" fill="${c}" fill-opacity="0.3"/>`,
      );
      for (const mark of row.marks) {
        const kind = spec.kinds[mark.kind]!;
        const last = mark.at === end;
        if (last) {
          out.push(`<circle cx="${x(mark.at)}" cy="${y}" r="7" fill="${c}"/>`);
          text(`${mark.at} ms`, x(mark.at) + 13, y + 5, { size: 14.5, weight: 700 });
        } else {
          out.push(
            kind.shape === 'diamond'
              ? `<rect x="${x(mark.at) - 4.5}" y="${y - 4.5}" width="9" height="9" transform="rotate(45 ${x(mark.at)} ${y})" fill="${t.card}" stroke="${c}" stroke-width="2"/>`
              : `<circle cx="${x(mark.at)}" cy="${y}" r="5" fill="${t.card}" stroke="${c}" stroke-width="2"/>`,
          );
          text(`${mark.at}`, x(mark.at), y - 11, { size: 12, fill: t.muted, anchor: 'middle' });
        }
      }
      y += 22;
    }
    // The axis, behind the rows: a line every 100 ms.
    const lines: string[] = [];
    for (let ms = 0; ms <= max; ms += 100) {
      lines.push(
        `<line x1="${x(ms)}" y1="${top + 24}" x2="${x(ms)}" y2="${y}" stroke="${t.line}" stroke-width="1" stroke-dasharray="2 3"/>`,
      );
      text(ms === 0 ? '0' : `${ms} ms`, x(ms), y + 13, {
        size: 11.5,
        fill: t.muted,
        anchor: ms === 0 ? 'start' : 'middle',
      });
    }
    out.splice(grid, 0, ...lines);
    y += 28;
    // What each mark is.
    const c = t.muted;
    for (const kind of Object.values(spec.kinds)) {
      const [cx, cy] = [x0 + 6, y + 5];
      out.push(
        kind.shape === 'diamond'
          ? `<rect x="${cx - 4}" y="${cy - 4}" width="8" height="8" transform="rotate(45 ${cx} ${cy})" fill="none" stroke="${c}" stroke-width="2"/>`
          : kind.shape === 'ring'
            ? `<circle cx="${cx}" cy="${cy}" r="4.5" fill="none" stroke="${c}" stroke-width="2"/>`
            : `<circle cx="${cx}" cy="${cy}" r="6" fill="${c}"/>`,
      );
      text(kind.name, x0 + 22, y + 9, { size: 12.5, fill: t.text });
      y += 19;
    }
  }

  /** Steps between lanes, top to bottom: the words on a line of their own, the arrow under them. */
  function lanes(spec: Lanes) {
    const laneWidth = (W - 2 * PAD - (spec.lanes.length - 1) * 8) / spec.lanes.length;
    const laneX = Object.fromEntries(
      spec.lanes.map((lane, i) => [lane.id, PAD + laneWidth / 2 + i * (laneWidth + 8)]),
    );
    const colour = (id: string) => t[spec.lanes.find((lane) => lane.id === id)!.colour];
    for (const lane of spec.lanes) {
      const x = laneX[lane.id]!;
      out.push(
        `<rect x="${x - laneWidth / 2}" y="${y}" width="${laneWidth}" height="42" rx="6" fill="${colour(lane.id)}" fill-opacity="0.12" stroke="${colour(lane.id)}" stroke-opacity="0.55"/>`,
      );
      text(lane.name, x, y + 18, {
        size: 13.5,
        weight: 600,
        fill: colour(lane.id),
        anchor: 'middle',
      });
      text(lane.sub, x, y + 34, { size: 11.5, fill: t.muted, anchor: 'middle' });
    }
    y += 42 + 6;
    const lifelineFrom = y;
    const lifelines = out.length;
    y += 8;

    let n = 0;
    for (const step of spec.steps) {
      if ('mark' in step) {
        // A moment worth naming: the story is on screen.
        const c = t.good;
        y += 4;
        out.push(
          `<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="24" rx="12" fill="${t.card}"/>`,
        );
        out.push(
          `<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="24" rx="12" fill="${c}" fill-opacity="0.14" stroke="${c}" stroke-opacity="0.6"/>`,
        );
        text(step.mark, W / 2, y + 16, { weight: 600, fill: c, anchor: 'middle' });
        y += 24 + 12;
        continue;
      }
      n++;
      const from = 'from' in step ? step.from : step.at;
      const c = colour(from);
      const words = wrap(step.text, W - 2 * PAD - 26, 13);
      badge(n, PAD + 9, y + 8, c);
      // The card's own colour behind the words: a lane's line does not run through them.
      out.push(
        `<rect x="${PAD + 20}" y="${y - 3}" width="${W - 2 * PAD - 20}" height="${words.length * 17 + 6}" fill="${t.card}"/>`,
      );
      for (const piece of words) {
        line(piece, PAD + 25, y + 12);
        y += 17;
      }
      y += 4;
      const x1 = laneX[from]!;
      if ('to' in step) {
        const x2 = laneX[step.to]!;
        const dir = Math.sign(x2 - x1);
        out.push(
          `<line x1="${x1}" y1="${y + 6}" x2="${x2 - dir * 7}" y2="${y + 6}" stroke="${c}" stroke-width="2"${step.dashed ? ' stroke-dasharray="5 4"' : ''}/>`,
        );
        out.push(
          `<polygon points="${x2},${y + 6} ${x2 - dir * 9},${y + 1} ${x2 - dir * 9},${y + 11}" fill="${c}"/>`,
        );
        out.push(`<circle cx="${x1}" cy="${y + 6}" r="3.5" fill="${c}"/>`);
      } else {
        // Work inside one runtime: no arrow.
        out.push(`<rect x="${x1 - 5}" y="${y}" width="10" height="12" rx="3" fill="${c}"/>`);
      }
      y += 12 + 12;
    }

    const bottom = y - 4;
    out.splice(
      lifelines,
      0,
      ...spec.lanes.map(
        (lane) =>
          `<line x1="${laneX[lane.id]}" y1="${lifelineFrom}" x2="${laneX[lane.id]}" y2="${bottom}" stroke="${t.line}" stroke-width="1.5"/>`,
      ),
    );
  }
}

for (const [name, spec] of Object.entries(diagrams)) {
  for (const theme of Object.keys(THEMES) as Theme[])
    writeFileSync(path.join(import.meta.dirname, `${name}.${theme}.svg`), draw(spec, theme));
}
console.log(
  `Drew ${Object.keys(diagrams).length} diagrams, light and dark, in ${path.relative(process.cwd(), import.meta.dirname) || '.'}`,
);
