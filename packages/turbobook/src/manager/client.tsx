// The browser's side of the manager: the page the server made comes to life, and from then on it
// hears from the server what changed.
import type { Query } from '@tanstack/react-query';
import { RouterClient } from '@tanstack/react-router/ssr/client';
import { useEffect } from 'react';
import { hydrateRoot } from 'react-dom/client';

import { eventsUrl, type ChangeSignal } from '../shared/contracts.ts';
import type { Page } from './context.tsx';
import { fetchedByTheBrowser, pathOf } from './read.ts';
import { createAppRouter, type Routes } from './router.tsx';

declare global {
  interface Window {
    __turbobook: Page;
    // For the checks in `tools/`, which are typed by these.
    /** The page has come to life. */
    __turbobookHydrated?: true;
    __turbobookRouter: ReturnType<typeof createAppRouter>['router'];
    __turbobookQueries: ReturnType<typeof createAppRouter>['queryClient'];
    /** The errors React recovered from while it brought the server's page to life. */
    __turbobookRecoverable: string[];
  }
}

export function start(routes: Routes) {
  const { basename, live, url } = window.__turbobook;

  // A file of a static build answers more than the URL it was rendered for: every query of its
  // path, and `404.html` every address that has no file of its own. The page comes to life at the
  // URL the server rendered, and then moves to the real one.
  const actual = location.pathname + location.search + location.hash;
  if (location.pathname + location.search !== url)
    history.replaceState(history.state, '', url + location.hash);

  const { router, queryClient, arrived } = createAppRouter(routes, window.__turbobook);
  // What the page does not carry is asked for now, from what the page preloaded, so it is here
  // when React comes to the sidebar, and the sidebar comes to life with the rest of the shell. A
  // failure is the shell's to show, when it asks for them itself.
  for (const { queryKey, queryFn } of fetchedByTheBrowser(window.__turbobook))
    void queryClient.query({ queryKey, queryFn }).catch(() => {});

  function Hydrated() {
    useEffect(() => {
      void arrived().then(() => {
        // For the checks in `tools/`: the page has come to life.
        window.__turbobookHydrated = true;
        // Unless someone went elsewhere first: the shell comes to life before the page does.
        const rendered = location.pathname + location.search === url;
        if (rendered && location.pathname + location.search + location.hash !== actual)
          void router.navigate({ href: actual, replace: true });
      });
      if (!live) return;
      // The change signal names the answers that changed. The ones this tab holds are asked for
      // again: at once when they are on screen, and otherwise when they are next shown. After a
      // dropped connection the browser connects again by itself and the server sends what was missed.
      let events: EventSource;
      let again: ReturnType<typeof setTimeout>;
      /** The place of the last signal this tab heard. A page starts where the signal was when it was made. */
      let seen = `${live.epoch}:${live.at}`;
      const listen = () => {
        events = new EventSource(`${eventsUrl(basename)}?after=${seen}`);
        events.onmessage = heard;
        // After an answer that is no event stream (a proxy's error page while the server restarts)
        // the browser gives up. Then this asks again.
        events.onerror = () =>
          events.readyState === EventSource.CLOSED && (again = setTimeout(listen, 1000));
      };
      /** The addresses the signals of one moment name. One save can name an answer several times, and it is asked for once. */
      let named = new Set<string>();
      let due = false;
      const heard = (event: MessageEvent<string>) => {
        seen = event.lastEventId || seen;
        const { epoch, key, paths } = JSON.parse(event.data) as ChangeSignal;
        // Another server than the one that made this page, or the manager's own files were linked
        // again: everything is asked for again, the page's scripts included.
        if (epoch !== live.epoch || key === 'link') return location.reload();
        for (const path of paths) named.add(path);
        if (!due) setTimeout(askAgain);
        due = true;
      };
      const askAgain = () => {
        const paths = named;
        named = new Set();
        due = false;
        const isNamed = (query: Query) => paths.has(pathOf(query.queryKey));
        const failed = (match: { status: string }) => match.status !== 'success';
        const held = queryClient.getQueryCache().findAll({ predicate: isNamed });
        // Nothing this tab holds is named, and nothing waits to be tried again.
        if (held.length === 0 && !router.state.matches.some(failed)) return;
        // An answer that is on its way to a loader may still be the one of before, and its arrival
        // would make it look new. So it is asked for again once it is here.
        for (const query of held) {
          const restarts = query.isActive() && query.state.data !== undefined;
          if (query.state.fetchStatus === 'fetching' && !restarts)
            void query.promise
              ?.catch(() => {})
              .then(() => queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true }));
        }
        void queryClient.invalidateQueries({ predicate: isNamed });
        // The loaders of the open page run again. An answer that is gone now (its story was removed)
        // becomes the problem of its route, and a route that had nothing to show (a file was
        // broken, on a page the server could not make) tries again.
        void router.invalidate({ filter: failed });
      };
      listen();
      return () => {
        clearTimeout(again);
        events.close();
      };
    }, []);
    return null;
  }

  const recoverable: string[] = (window.__turbobookRecoverable = []);
  window.__turbobookRouter = router;
  window.__turbobookQueries = queryClient;
  // Inside the router, so its effect runs when the page the server made has come to life, and not while it waits for its modules.
  router.options.InnerWrap = ({ children }) => (
    <>
      {children}
      <Hydrated />
    </>
  );
  hydrateRoot(document, <RouterClient router={router} />, {
    onRecoverableError: (error) => recoverable.push(String(error)),
  });
}
