import type { ReactNode } from 'react';
import { reports, type Json } from 'turbobook/contracts';
import {
  actionCalls,
  api,
  Button,
  clearStream,
  read,
  TabBadge,
  useParams,
  useReport,
  useStream,
  useSuspenseQuery,
  type ActionCall,
  type LoaderArgs,
} from 'turbobook/manager';

import { handlersOf } from './handlers.ts';

/** A value on one line, as its row shows it closed. */
const show = (value: Json) => (typeof value === 'string' ? value : JSON.stringify(value));

/** How a value starts, as a closed row shows it: `{event: "click", …}`, `["ada@example.com", {…}]`. */
function preview(value: Json): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const short = (item: Json) => {
    if (item !== null && typeof item === 'object') return Array.isArray(item) ? '[…]' : '{…}';
    const text = JSON.stringify(item);
    return text.length > 40 ? `${text.slice(0, 40)}…` : text;
  };
  const entries = Array.isArray(value)
    ? value.map((item) => short(item))
    : Object.entries(value).map(([key, item]) => `${key}: ${short(item)}`);
  const shown = `${entries.slice(0, 3).join(', ')}${entries.length > 3 ? ', …' : ''}`;
  return Array.isArray(value) ? `[${shown}]` : `{${shown}}`;
}

/**
 * A value that opens, as Storybook's inspector does: a list or an object is a line that opens to
 * show what is in it, one line per item, and so on down. The platform's `<details>` does the
 * opening, so it works before the page has come to life and with the keyboard.
 */
function Inspect({ name, value }: { name: ReactNode; value: Json }): ReactNode {
  if (value === null || typeof value !== 'object')
    return (
      <div className="turbobook-inspect-leaf">
        {name}: <span className="text-positive-foreground">{JSON.stringify(value)}</span>
      </div>
    );
  const entries = Array.isArray(value)
    ? value.map((item, index): [string, Json] => [String(index), item])
    : Object.entries(value);
  return (
    <details className="turbobook-inspect">
      <summary>
        {name}: <span className="text-muted-foreground">{preview(value)}</span>
      </summary>
      <div className="pl-4">
        {entries.map(([key, item]) => (
          <Inspect
            key={key}
            name={<span className="text-purple-700 dark:text-purple-300">{key}</span>}
            value={item}
          />
        ))}
      </div>
    </details>
  );
}

type Call = ActionCall & { times: number };
/** Calls in a row that are the same (the same action, with the same values) are one line with how often, as in Storybook. */
const repeated = (calls: ActionCall[]) =>
  calls.reduce<Call[]>((lines, call) => {
    const last = lines.at(-1);
    if (last && last.name === call.name && show(last.args) === show(call.args))
      lines[lines.length - 1] = { ...call, times: last.times + 1 };
    else lines.push({ ...call, times: 1 });
    return lines;
  }, []);

/** The tab says how many calls this tab heard, as Storybook's does. Nothing is heard before the page has come to life. */
export function ActionsBadge() {
  const { storyId } = useParams();
  const count = useStream(actionCalls, storyId).length;
  return <TabBadge count={count || undefined} label={count ? `${count} calls` : undefined} />;
}

/**
 * The story as the server has it, with what its last run reported: which of its args are
 * functions is read from that. It is the core's own answer, the one the story's page asks for too,
 * so this panel costs no request.
 */
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.query(story(params.storyId));

export default function ActionsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(story(storyId));
  // The story page of this tab reports the story too, and what it says is the newest.
  const reported = useReport(reports.prepared, storyId);
  const handlers = handlersOf(reported ?? data.prepared);
  // What the story page of this tab reported: the calls of its newest run, and how that run went.
  const actions = useStream(actionCalls, storyId);
  const renderedMs = useReport(reports.render, storyId)?.ms;

  return (
    <div data-testid="actions">
      {/* Known on the server, so it is there from the first paint and nothing below it moves it. */}
      <p className="text-muted-foreground border-border border-b px-5 py-2.5 text-[13px]">
        {handlers.length > 0 ? (
          <>
            This story reports calls to{' '}
            {handlers.map((name, i) => (
              <span key={name}>
                {i > 0 && ', '}
                <code className="border-border bg-muted rounded-sm border px-1 py-0.5 text-[12px]">
                  {name}
                </code>
              </span>
            ))}
            .
          </>
        ) : (
          'This story has no action args.'
        )}
      </p>
      {/* A log: what the story page reported, in the order it happened. */}
      <ol className="font-mono text-[12px]">
        {renderedMs !== undefined && (
          <li
            className="border-border text-muted-foreground flex gap-3 border-b px-5 py-2"
            data-testid="rendered"
          >
            story rendered <span className="flex-1">{renderedMs} ms after its run started</span>
          </li>
        )}
        {repeated(actions).map((action, i) => (
          <li
            key={i}
            className="border-border flex items-start gap-3 border-b px-5 py-2"
            data-testid="action"
          >
            <span className="min-w-0 flex-1">
              <Inspect
                name={<span className="text-primary font-bold">{action.name}</span>}
                // One value is shown as itself, more as the list they are.
                value={action.args.length === 1 ? action.args[0] : action.args}
              />
            </span>
            {action.times > 1 && (
              <span className="turbobook-fact" aria-label={`${action.times} times`}>
                {action.times}
              </span>
            )}
            <time className="text-muted-foreground">
              {new Date(action.at).toLocaleTimeString()}
            </time>
          </li>
        ))}
      </ol>
      {actions.length > 0 && (
        <div className="px-5 py-2">
          <Button variant="outline" size="xs" onClick={() => clearStream(actionCalls, storyId)}>
            Clear
          </Button>
        </div>
      )}
    </div>
  );
}
