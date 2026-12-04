// The page's first script goes into a page as text, so it has to work with nothing around it.
// This runs that text in a context that holds only what a browser gives a page, and reads what it
// tells the host: a message of the contract.
import assert from 'node:assert/strict';
import { test } from 'vitest';
import vm from 'node:vm';

import { isUp, type RenderFact } from '../shared/contracts.ts';
import { EARLY_FAILURES } from './fail.ts';

/** A page at `pathname` that has run its first script, and nothing else yet. */
function page(pathname: string) {
  const listeners: Record<string, (event: object) => void> = {};
  const posted: unknown[] = [];
  const shown = { textContent: '', hidden: true };
  class HTMLScriptElement {
    src = 'http://localhost/assets/page.js';
  }
  const window: { __turbobookPage?: { doc: string; started?: boolean } } = {};
  vm.runInNewContext(EARLY_FAILURES, {
    window,
    location: { pathname, search: '?args=%7B%7D' },
    document: { getElementById: (id: string) => (id === 'turbobook-error' ? shown : null) },
    parent: { postMessage: (message: unknown) => posted.push(message) },
    addEventListener: (type: string, listener: (event: object) => void) => void (listeners[type] = listener),
    HTMLScriptElement,
  });
  return { window, listeners, posted, shown, script: new HTMLScriptElement() };
}

test('the first script gives the document its id', () => {
  const { window } = page('/__turbobook/preview/example-button--primary/');
  assert.match(window.__turbobookPage!.doc, /^[a-z0-9]+$/);
});

test('an error nobody caught, before the page’s own script: the run failed, said as the contract says it, and shown', () => {
  const { window, listeners, posted, shown } = page('/__turbobook/preview/example-button--primary/');
  listeners.error({ target: window, error: new SyntaxError('Unexpected token'), message: 'Uncaught SyntaxError: Unexpected token' });
  // The failure, and then that nothing more will be said of this run.
  assert.deepEqual(posted.map((message) => isUp(message) && message.type), ['report', 'settled']);
  const [message] = posted;
  assert.ok(isUp(message) && message.type === 'report');
  assert.deepEqual(
    { run: message.run, storyId: message.storyId, url: message.url, kind: message.kind, scope: message.scope, mode: message.mode },
    { run: 1, storyId: 'example-button--primary', url: '/__turbobook/preview/example-button--primary/?args=%7B%7D', kind: 'core/render', scope: 'story', mode: 'fact' },
  );
  const fact = message.value as RenderFact;
  assert.deepEqual([fact.phase, fact.status, fact.error?.message], ['failed', 'error', 'Unexpected token']);
  assert.equal(shown.hidden, false);
  assert.match(shown.textContent, /Unexpected token/);
});

test('a script that does not load, and a promise nobody caught. An image that does not load is not a failure of the page', () => {
  const { window, listeners, posted, script } = page('/preview/a--b');
  listeners.error({ target: script });
  listeners.unhandledrejection({ target: window, reason: 'no such module' });
  listeners.error({ target: { src: 'http://localhost/logo.png' } });
  assert.deepEqual(
    posted.flatMap((message) => (isUp(message) && message.type === 'report' ? [(message.value as RenderFact).error?.message] : [])),
    ['The script http://localhost/assets/page.js could not be loaded.', 'no such module'],
  );
});

test('once the page’s own script has started, a failure is that script’s to report', () => {
  const { window, listeners, posted } = page('/preview/a--b/');
  window.__turbobookPage!.started = true;
  listeners.error({ target: window, error: new Error('later') });
  assert.equal(posted.length, 0);
});
