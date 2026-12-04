import { Button, clearActions, previewState, useLoaderData, useParams, type ActionEvent, type ClientLoaderArgs } from 'sb/manager';

import type { ActionsData } from './panel.loader.ts';

/**
 * A change from the preview: the story page reports a call, the manager revalidates, and this
 * runs again. It reads the log from the manager's memory, next to what the server already said.
 */
export async function clientLoader({ params, serverLoader }: ClientLoaderArgs) {
  const { actions, renderedMs } = previewState(params.storyId!);
  return { ...(await serverLoader<ActionsData>()), actions, renderedMs };
}

const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

export default function ActionsPanel() {
  const { handlers, actions = [], renderedMs } = useLoaderData() as ActionsData & { actions?: ActionEvent[]; renderedMs?: number };
  const { storyId } = useParams();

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
                <code className="border-border bg-muted rounded-sm border px-1 py-0.5 text-[12px]">{name}</code>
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
          <li className="border-border text-muted-foreground flex gap-3 border-b px-5 py-2" data-testid="rendered">
            story rendered <span className="flex-1">{renderedMs} ms after its page was requested</span>
          </li>
        )}
        {actions.map((action) => (
          <li key={action.id} className="border-border flex gap-3 border-b px-5 py-2" data-testid="action">
            <span className="text-primary font-bold">{action.name}</span>
            <span className="text-muted-foreground min-w-0 flex-1 truncate">({action.args.map(show).join(', ')})</span>
            <time className="text-muted-foreground">{new Date(action.at).toLocaleTimeString()}</time>
          </li>
        ))}
      </ol>
      {actions.length > 0 && (
        <div className="px-5 py-2">
          <Button variant="outline" size="xs" onClick={() => clearActions(storyId!)}>
            Clear
          </Button>
        </div>
      )}
    </div>
  );
}
