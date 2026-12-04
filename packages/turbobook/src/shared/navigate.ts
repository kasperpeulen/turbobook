// The way down, as code: a host gives a story page its next state by navigating it. Any host calls
// these two (the manager's frame, a test runner, the page itself when it has no host), and a story
// page asks `isPageState` which navigations to handle.
//
// A navigation is marked, because the page's own code navigates too: `history.pushState`, a link to
// `#section`, a form, `location.reload()`. Those are the story's business and stay the browser's.

const MARK = { turbobook: 2 };

export const isPageState = (info: unknown) =>
  (info as { turbobook?: unknown } | null | undefined)?.turbobook === 2;

const quiet = (result: NavigationResult) => {
  // A navigation that is overtaken by the next one rejects. That is how it is meant to end.
  result.committed?.catch(() => {});
  result.finished?.catch(() => {});
};

/**
 * Shows another page state. A page that listens takes it in place. In every other case the browser
 * loads a fresh document: the page is broken or still loading, it is on another origin, or the
 * browser has no Navigation API. Never set `iframe.src` for this: that adds an entry to the top
 * page's history.
 */
export function showPage(page: Window, url: string, history: 'replace' | 'push' = 'replace') {
  try {
    quiet(page.navigation.navigate(url, { history, info: MARK }));
  } catch {
    page.location[history === 'push' ? 'assign' : 'replace'](url);
  }
}

/** Runs the story again as it is. Sending the same URL again does not: that is not a change. */
export function rerunPage(page: Window, url: string) {
  try {
    quiet(page.navigation.reload({ info: MARK }));
  } catch {
    page.location.replace(url);
  }
}
