// The first script of a story page, inline and classic, so it is there before any module. Until the
// page's own script has started, a failure has nobody else to report it: a script that does not
// load, a syntax error, an import that is not there. This puts the error on the page and tells the
// host, in the shape of `contracts.ts`. It also gives the document its id.
//
// The page gets this function as text, so it uses nothing but itself: no import, no helper, nothing
// from around it. `fail.test.ts` runs that text where there is nothing else.
import type { RenderFact, Up } from '../shared/contracts.ts';

export function reportEarlyFailures() {
  const page: NonNullable<Window['__turbobookPage']> = (window.__turbobookPage = { doc: Math.random().toString(36).slice(2) });
  function fail(event: Event | ErrorEvent | PromiseRejectionEvent) {
    const script = event.target instanceof HTMLScriptElement ? event.target : undefined;
    if (page.started || !(script || event.target === window)) return;
    const thrown: unknown = ('reason' in event && event.reason) || ('error' in event && event.error) || undefined;
    const reason: { message?: unknown; stack?: string } = (typeof thrown === 'object' && thrown) || {};
    const message = script ? 'The script ' + script.src + ' could not be loaded.' : String(reason.message || ('message' in event && event.message) || thrown);
    const element = document.getElementById('turbobook-error');
    if (element) {
      element.textContent = reason.stack || message;
      element.hidden = false;
    }
    const storyId = decodeURIComponent((/\/preview\/([^/]+)\/?$/.exec(location.pathname) || [])[1] || '');
    const value: RenderFact = { phase: 'failed', status: 'error', error: { message: message, stack: reason.stack } };
    const report: Up = { turbobook: 2, doc: page.doc, run: 1, storyId: storyId, url: location.pathname + location.search, type: 'report', kind: 'core/render', scope: 'story', mode: 'fact', value: value as never };
    parent.postMessage(report, '*');
    // Nothing more will be said about a run that never started.
    const settled: Up = { turbobook: 2, doc: page.doc, run: 1, storyId: storyId, url: location.pathname + location.search, type: 'settled' };
    parent.postMessage(settled, '*');
  }
  addEventListener('error', fail, true);
  addEventListener('unhandledrejection', fail);
}

/** The script, as a page gets it. */
export const EARLY_FAILURES = `(${reportEarlyFailures})()`;
