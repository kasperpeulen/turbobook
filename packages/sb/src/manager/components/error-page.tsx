import { isRouteErrorResponse, useRouteError } from 'react-router';

import { Toolbar } from './toolbar.tsx';

/**
 * What a route shows when its data or its component fails. Every route has one, so an error takes
 * the place of the part that failed and the rest of the shell stays.
 */
function ErrorCard() {
  const error = useRouteError();
  const answered = isRouteErrorResponse(error);
  const message = answered ? (typeof error.data === 'string' && error.data) || `The server answered ${error.status}.` : String((error as Error)?.message ?? error);
  // What the server says about a request (there is no such story) is the headline. A failure is the detail under one.
  const expected = answered && error.status < 500;
  return (
    <div className="bg-muted min-h-0 flex-1 overflow-auto p-6" data-testid="error-page">
      <div className="border-destructive bg-background mx-auto max-w-[1000px] rounded-md border p-5 shadow-sm" role="alert">
        <h1 className="flex items-center gap-2 text-[18px]">
          <span className="bg-destructive size-2.5 shrink-0 rounded-full" />
          {expected ? message : 'This could not be shown'}
        </h1>
        {!expected && <pre className="bg-muted text-muted-foreground mt-4 overflow-auto rounded-md p-4 font-mono text-[12px] whitespace-pre-wrap">{message}</pre>}
      </div>
    </div>
  );
}

/** A page keeps its toolbar, and with it the way back to a hidden sidebar. */
const ErrorPage = () => (
  <>
    <Toolbar />
    <ErrorCard />
  </>
);

/** The error boundary of a route: a page (a child of the root) or a part of one. */
export const errorBoundary = (parent: string | undefined) => (parent === 'root' ? ErrorPage : ErrorCard);
