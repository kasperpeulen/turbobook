// Draws the README's diagrams as SVG files, one for GitHub's light theme and one for its dark theme.
// The diagrams themselves are in `diagrams.mjs`, as data. After a change there: `node docs/diagrams/draw.mjs`.
//
// They are drawn for a phone: 440 units wide, so on a phone a unit is about a pixel and the text
// stays near 12 px. A step's words are a full line above its arrow, not a label squeezed between two lanes.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { diagrams } from './diagrams.mjs';

const W = 440;
const PAD = 14;
const SANS = `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`;

// GitHub's own colours (Primer), so a diagram sits in the page like the text around it.
const THEMES = {
  light: { card: '#f6f8fa', border: '#d1d9e0', text: '#1f2328', muted: '#59636e', line: '#c8d1da', server: '#1a7f37', manager: '#0969da', page: '#8250df', other: '#59636e', good: '#1a7f37', bad: '#cf222e' },
  dark: { card: '#151b23', border: '#3d444d', text: '#f0f6fc', muted: '#9198a1', line: '#3d444d', server: '#3fb950', manager: '#4493f8', page: '#ab7df8', other: '#9198a1', good: '#3fb950', bad: '#f85149' },
};

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Text with `code` in it, as pieces. */
const pieces = (text) => text.split(/(`[^`]+`)/).filter(Boolean).map((piece) => (piece.startsWith('`') ? { code: true, text: piece.slice(1, -1) } : { code: false, text: piece }));
/** How wide a piece is drawn, near enough: there is no font to measure with, so a line is given room to spare. */
const widthOf = (piece, size) => piece.text.length * size * (piece.code ? 0.61 : 0.54);

/** Breaks text into lines that fit `width`. Code is not broken inside a word. */
function wrap(text, width, size) {
  const words = pieces(text).flatMap((piece) => piece.text.split(/(?<= )/).map((word) => ({ code: piece.code, text: word })));
  const lines = [[]];
  let used = 0;
  for (const word of words) {
    const w = widthOf(word, size);
    if (used + w > width && lines.at(-1).length > 0) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1).push(word);
    used += w;
  }
  return lines;
}

function draw(spec, theme) {
  const t = THEMES[theme];
  const out = [];
  const colourOf = (name) => t[name ?? 'other'];
  /** The card's colour around the text, so a line behind it does not run through the letters. */
  const halo = `paint-order="stroke" stroke="${t.card}" stroke-width="5" stroke-linejoin="round"`;
  const line = (words, x, y, { size = 12.5, fill = t.text, weight = 400, anchor = 'start', haloed = true } = {}) => {
    const spans = words.map((word) => `<tspan${word.code ? ` font-family="${MONO}" font-size="${size - 1}"` : ''}>${escape(word.text)}</tspan>`).join('');
    out.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" xml:space="preserve" ${haloed ? halo : ''}>${spans}</text>`);
  };
  const text = (words, x, y, options) => line(pieces(words), x, y, options);

  let y = PAD;

  // The title of the card: what you do, and in which Storybook.
  if (spec.title) {
    text(spec.title, PAD, y + 15, { size: 14, weight: 600, haloed: false });
    y += 22;
    if (spec.subtitle) {
      for (const words of wrap(spec.subtitle, W - 2 * PAD, 12)) {
        line(words, PAD, y + 12, { size: 12, fill: t.muted, haloed: false });
        y += 16;
      }
    }
    y += 10;
  }

  if (spec.boxes) {
    // A picture laid out by hand: boxes and the arrows between them, at the places the data gives.
    for (const box of spec.boxes) {
      const c = colourOf(box.colour);
      out.push(`<rect x="${box.x}" y="${y + box.y}" width="${box.w}" height="${box.h}" rx="8" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-opacity="0.6"${box.dashed ? ' stroke-dasharray="5 4"' : ''}/>`);
      text(box.name, box.x + 12, y + box.y + 21, { size: 14, weight: 700, fill: c, haloed: false });
      (box.lines ?? []).forEach((words, i) => text(words, box.x + 12, y + box.y + 39 + i * 16, { size: 12, fill: i === 0 ? t.muted : t.text, haloed: false }));
    }
    for (const arrow of spec.arrows) {
      const c = colourOf(arrow.colour);
      const points = arrow.points.map(([px, py]) => [px, y + py]);
      const [[ax, ay], [bx, by]] = points.slice(-2);
      const length = Math.hypot(bx - ax, by - ay);
      const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
      // The line ends where the arrowhead begins.
      const line = [...points.slice(0, -1), [bx - ux * 8, by - uy * 8]];
      out.push(`<polyline points="${line.map((point) => point.join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"${arrow.dashed ? ' stroke-dasharray="5 4"' : ''}/>`);
      out.push(`<polygon points="${bx},${by} ${bx - ux * 10 - uy * 5},${by - uy * 10 + ux * 5} ${bx - ux * 10 + uy * 5},${by - uy * 10 - ux * 5}" fill="${c}"/>`);
      (arrow.label ?? []).forEach((words, i) => text(words, arrow.at[0], y + arrow.at[1] + i * 15, { size: 12, weight: i === 0 ? 600 : 400, fill: i === 0 ? t.text : t.muted }));
    }
    y += spec.height;
    return finish();
  }

  // The lanes: who takes part, left to right.
  const lanes = spec.lanes;
  const laneWidth = (W - 2 * PAD - (lanes.length - 1) * 8) / lanes.length;
  const laneX = Object.fromEntries(lanes.map((lane, i) => [lane.id, PAD + laneWidth / 2 + i * (laneWidth + 8)]));
  const colour = (id) => t[lanes.find((lane) => lane.id === id)?.colour ?? 'other'];
  for (const lane of lanes) {
    const x = laneX[lane.id];
    out.push(`<rect x="${x - laneWidth / 2}" y="${y}" width="${laneWidth}" height="${lane.sub ? 40 : 28}" rx="6" fill="${colour(lane.id)}" fill-opacity="0.12" stroke="${colour(lane.id)}" stroke-opacity="0.55"/>`);
    text(lane.name, x, y + 18, { size: 13, weight: 600, fill: colour(lane.id), anchor: 'middle', haloed: false });
    if (lane.sub) text(lane.sub, x, y + 33, { size: 10.5, fill: t.muted, anchor: 'middle', haloed: false });
  }
  y += (lanes.some((lane) => lane.sub) ? 40 : 28) + 6;
  const lifelineFrom = y;
  const lifelines = out.length;
  y += 8;

  // The steps, top to bottom: the words on a line of their own, the arrow under them.
  let n = 0;
  for (const step of spec.steps) {
    if (step.mark) {
      // A moment worth naming: the story is on screen.
      const c = t[step.tone ?? 'good'];
      y += 4;
      out.push(`<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="24" rx="12" fill="${t.card}"/>`);
      out.push(`<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="24" rx="12" fill="${c}" fill-opacity="0.14" stroke="${c}" stroke-opacity="0.6"/>`);
      text(step.mark, W / 2, y + 16, { size: 12.5, weight: 600, fill: c, anchor: 'middle', haloed: false });
      y += 24 + 12;
      continue;
    }
    n++;
    const from = step.from ?? step.at;
    const c = colour(from);
    const lines = wrap(step.text, W - 2 * PAD - 24, 12.5);
    out.push(`<circle cx="${PAD + 8}" cy="${y + 8}" r="8.5" fill="${c}"/>`);
    out.push(`<text x="${PAD + 8}" y="${y + 12}" font-size="10.5" font-weight="700" fill="${t.card}" text-anchor="middle">${n}</text>`);
    // The card's own colour behind the words: a lane's line does not run through them.
    out.push(`<rect x="${PAD + 20}" y="${y - 3}" width="${W - 2 * PAD - 20}" height="${lines.length * 16 + 6}" fill="${t.card}"/>`);
    for (const words of lines) {
      line(words, PAD + 24, y + 12, { haloed: false });
      y += 16;
    }
    y += 4;
    const x1 = laneX[from];
    if (step.to) {
      const x2 = laneX[step.to];
      const dir = Math.sign(x2 - x1);
      out.push(`<line x1="${x1}" y1="${y + 6}" x2="${x2 - dir * 7}" y2="${y + 6}" stroke="${c}" stroke-width="2"${step.dashed ? ' stroke-dasharray="5 4"' : ''}/>`);
      out.push(`<polygon points="${x2},${y + 6} ${x2 - dir * 9},${y + 1} ${x2 - dir * 9},${y + 11}" fill="${c}"/>`);
      out.push(`<circle cx="${x1}" cy="${y + 6}" r="3.5" fill="${c}"/>`);
    } else {
      // Work inside one runtime: no arrow.
      out.push(`<rect x="${x1 - 5}" y="${y}" width="10" height="12" rx="3" fill="${c}"/>`);
    }
    y += 12 + 12;
  }

  const bottom = y - 4;
  const lines = lanes.map((lane) => `<line x1="${laneX[lane.id]}" y1="${lifelineFrom}" x2="${laneX[lane.id]}" y2="${bottom}" stroke="${t.line}" stroke-width="1.5"/>`);
  out.splice(lifelines, 0, ...lines);

  return finish();

  function finish() {
  // What to take from it, under the picture.
  if (spec.foot) {
    y += 6;
    for (const words of wrap(spec.foot, W - 2 * PAD, 12)) {
      line(words, PAD, y + 12, { size: 12, fill: t.muted, haloed: false });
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
  }
}

for (const [name, spec] of Object.entries(diagrams)) {
  for (const theme of Object.keys(THEMES)) writeFileSync(path.join(import.meta.dirname, `${name}.${theme}.svg`), draw(spec, theme));
}
console.log(`Drew ${Object.keys(diagrams).length} diagrams, light and dark, in ${path.relative(process.cwd(), import.meta.dirname) || '.'}`);
