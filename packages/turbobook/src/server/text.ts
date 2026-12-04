// An answer written for a reader. Every address of the API also answers as Markdown: at
// `<address>.md`, or asked for with `Accept: text/markdown`. A route says how its answer reads by
// setting `text` in its handler; one that does not is read as its JSON. A command line prints this,
// and an agent reads it: short, and ending with what to ask next.
//
// The text names addresses, as `story/<id>`, and nothing of who asks: it is also a file of a static
// build, read with `curl`.
import type { ErrorInfo, SourceLocation, Status } from '../shared/contracts.ts';

/** Does this request ask for text? */
export const asksForText = (request: Request) =>
  new URL(request.url).pathname.endsWith('.md') ||
  request.headers.get('accept')?.split(',')[0]?.trim() === 'text/markdown';

/** An answer that has no text of its own: its message when it is one, otherwise its JSON. */
export function jsonAsText(json: unknown): string {
  const keys = json && typeof json === 'object' && !Array.isArray(json) ? Object.keys(json) : [];
  if (keys.length === 1 && keys[0] === 'message')
    return String((json as { message: unknown }).message);
  return `\`\`\`json\n${JSON.stringify(json, null, 2)}\n\`\`\``;
}

/** How a status reads. Nothing: no run of the story's source as it is now. */
export const said = (status: Status | undefined) =>
  ({ error: 'failed', warning: 'passed, with warnings', pending: 'pending', success: 'passed' })[
    status!
  ] ?? 'not run';

/** A place in the author's code, as the dev server names it: `src/Button.stories.tsx:12:5`. */
export const place = (at: SourceLocation | undefined) =>
  at ? `${at.file.replace(/^\//, '')}:${at.line}:${at.column}` : undefined;

/** An error in a line: its message's first line, and where. */
export const errorLine = (error: Pick<ErrorInfo, 'message' | 'at'>) =>
  [error.message.split('\n')[0], place(error.at) && `at ${place(error.at)}`]
    .filter(Boolean)
    .join(' ');

/** What an error says in full (an assertion says what it expected and what it got), where it was, and at most `lines` lines of it. */
export function errorText(error: Pick<ErrorInfo, 'message' | 'at'>, lines = 20) {
  const message = error.message.split('\n');
  const kept = message.slice(0, lines).join('\n');
  const more = message.length > lines ? `\n… ${message.length - lines} more lines` : '';
  return `${place(error.at) ? `At \`${place(error.at)}\`:\n` : ''}\`\`\`\n${kept}${more}\n\`\`\``;
}

/** A value as it reads in a line: short, and cut when it is long. */
export const short = (value: unknown, max = 80) => {
  const text =
    typeof value === 'string' ? JSON.stringify(value) : (JSON.stringify(value) ?? 'undefined');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/** A table. Cells are made to fit on one line. */
export function table(head: string[], rows: string[][]) {
  const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n+/g, ' ');
  return [head, head.map(() => '--'), ...rows]
    .map((row) => `| ${row.map(cell).join(' | ')} |`)
    .join('\n');
}

/** Lines to ask next, each an address and what it answers. */
export const next = (lines: [address: string, what: string][]) =>
  `Next:\n${lines.map(([address, what]) => `- \`${address}\`: ${what}`).join('\n')}`;

/** Blocks of text, one blank line between them; a block that is nothing is left out. */
export const blocks = (...parts: (string | false | undefined | null)[]) =>
  parts.filter((part): part is string => Boolean(part)).join('\n\n');
