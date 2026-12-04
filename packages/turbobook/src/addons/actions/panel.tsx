import { reports } from 'turbobook/contracts';
import {
  actionCalls,
  api,
  Button,
  clearStream,
  read,
  useParams,
  useReport,
  useStream,
  useSuspenseQuery,
  type LoaderArgs,
} from 'turbobook/manager';

import { handlersOf } from './handlers.ts';

const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

/**
 * The story as the server has it, with what its last run reported: which of its args are
 * functions is read from that. It is the core's own answer, the one the story's page asks for too,
 * so this panel costs no request.
 */
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.fetchQuery(story(params.storyId));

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
        {actions.map((action, i) => (
          <li key={i} className="border-border flex gap-3 border-b px-5 py-2" data-testid="action">
            <span className="text-primary font-bold">{action.name}</span>
            <span className="text-muted-foreground min-w-0 flex-1 truncate">
              ({action.args.map(show).join(', ')})
            </span>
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
