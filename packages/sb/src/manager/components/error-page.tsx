import { isRouteErrorResponse, useRouteError } from 'react-router';

export function ErrorPage() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error) ? `${error.status} ${typeof error.data === 'string' ? error.data : error.statusText}` : String((error as Error)?.message ?? error);
  return (
    <div className="flex h-full items-center justify-center p-8" data-testid="error-page">
      <div className="max-w-lg">
        <h1 className="mb-2 text-xl font-bold">This page could not be shown</h1>
        <pre className="text-muted-foreground text-[13px] whitespace-pre-wrap">{message}</pre>
      </div>
    </div>
  );
}
