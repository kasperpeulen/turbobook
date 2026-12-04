import { Button, clearActions, previewState, useLoaderData, useParams, type ActionEvent, type ClientLoaderArgs } from 'sb/manager';

import type { ActionsData } from './panel.loader.ts';

/**
 * A change from the preview: the story page reports a call, the manager revalidates, and this
 * runs again. It reads the log from the manager's memory, next to what the server already said.
 */
export async function clientLoader({ params, serverLoader }: ClientLoaderArgs) {
  return { ...(await serverLoader<ActionsData>()), actions: previewState(params.storyId!).actions };
}

const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

export default function ActionsPanel() {
  const { handlers, actions = [] } = useLoaderData() as ActionsData & { actions?: ActionEvent[] };
  const { storyId } = useParams();

  if (actions.length === 0) {
    return (
      <p className="text-muted-foreground px-5 py-4 text-[13px]" data-testid="actions">
        {handlers.length > 0 ? (
          <>
            No calls yet. This story reports calls to{' '}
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
    );
  }

  return (
    <div data-testid="actions">
      <ol className="font-mono text-[12px]">
        {actions.map((action) => (
          <li key={action.id} className="border-border flex gap-3 border-b px-5 py-2">
            <span className="text-primary font-bold">{action.name}</span>
            <span className="text-muted-foreground min-w-0 flex-1 truncate">({action.args.map(show).join(', ')})</span>
            <time className="text-muted-foreground">{new Date(action.at).toLocaleTimeString()}</time>
          </li>
        ))}
      </ol>
      <div className="px-5 py-2">
        <Button variant="outline" size="xs" onClick={() => clearActions(storyId!)}>
          Clear
        </Button>
      </div>
    </div>
  );
}
