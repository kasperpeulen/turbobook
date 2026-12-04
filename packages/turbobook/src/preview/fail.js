// The first script of a story page, inline and classic, so it is there before any module. Until the
// page's own script has started, a failure has nobody else to report it: a script that does not
// load, a syntax error, an import that is not there. This puts the error on the page and tells the
// host, in the shape of `contracts.ts`. It also gives the document its id.
(function () {
  var page = (window.__turbobookPage = { doc: Math.random().toString(36).slice(2) });
  function fail(event) {
    var script = event.target && event.target.tagName === 'SCRIPT';
    if (page.started || !(script || event.target === window)) return;
    var reason = event.reason || event.error;
    var message = script ? 'The script ' + event.target.src + ' could not be loaded.' : String((reason && reason.message) || event.message || reason);
    var element = document.getElementById('turbobook-error');
    if (element) {
      element.textContent = (reason && reason.stack) || message;
      element.hidden = false;
    }
    var storyId = decodeURIComponent((/\/preview\/([^/]+)\/?$/.exec(location.pathname) || [])[1] || '');
    var value = { phase: 'failed', status: 'error', error: { message: message, stack: reason && reason.stack } };
    var run = { turbobook: 2, doc: page.doc, run: 1, storyId: storyId, url: location.pathname + location.search };
    parent.postMessage(Object.assign({ type: 'report', kind: 'core/render', scope: 'story', mode: 'fact', value: value }, run), '*');
    // Nothing more will be said about a run that never started.
    parent.postMessage(Object.assign({ type: 'settled' }, run), '*');
  }
  addEventListener('error', fail, true);
  addEventListener('unhandledrejection', fail);
})();
