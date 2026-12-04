import { useQueryErrorResetBoundary } from '@tanstack/react-query';
import type { ErrorComponentProps, NotFoundRouteProps } from '@tanstack/react-router';
import { useEffect } from 'react';

/**
 * What a route shows instead of itself. Every route has both of these, so it takes the place of
 * the part that failed and the rest of the shell stays: the sidebar, and the toolbar with the way
 * back to a sidebar that is hidden.
 */
function Problem({ message, expected }: { message: string; expected: boolean }) {
  return (
    <div className="bg-muted min-h-0 flex-1 overflow-auto p-6" data-testid="error-page">
      <div
        className="border-destructive bg-background mx-auto max-w-[1000px] rounded-md border p-5 shadow-sm"
        role="alert"
      >
        <h1 className="flex items-center gap-2 text-[18px]">
          <span className="bg-destructive size-2.5 shrink-0 rounded-full" />
          {expected ? message : 'This could not be shown'}
        </h1>
        {!expected && (
          <pre className="bg-muted text-muted-foreground mt-4 overflow-auto rounded-md p-4 font-mono text-[12px] whitespace-pre-wrap">
            {message}
          </pre>
        )}
      </div>
    </div>
  );
}

/** A failure: a loader or a component threw. It is the detail under a headline. */
export function Failed({ error }: ErrorComponentProps) {
  // A read that failed is asked again when the route is tried again.
  const { reset } = useQueryErrorResetBoundary();
  useEffect(reset, [reset]);
  return <Problem message={String((error as Error)?.message ?? error)} expected={false} />;
}

/** What the server says about a request (there is no such story) is the headline. */
export const Missing = ({ data }: NotFoundRouteProps) => (
  <Problem message={typeof data === 'string' ? data : 'There is no such page.'} expected />
);
