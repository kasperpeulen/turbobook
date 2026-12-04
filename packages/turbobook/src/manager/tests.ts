// The manager's side of the tests: what the server tells of them, and the three things a person
// can ask for. It is all the manager knows of running stories outside this tab: an answer and
// three writes at addresses of the API. What runs a story behind them is the server's to know.
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useTransition } from 'react';

import type { StoryId } from '../shared/contracts.ts';
import { api, tests } from './read.ts';

const { run, stop, watch } = api().tests;

/**
 * The tests, as the server last told them, and the writes. A write answers with what the tests are
 * after it, which is shown at once; every other tab hears of it through the change signal.
 * `pending`: a write is on its way. A stop is that until the run is over.
 */
export function useTests() {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(tests);
  const [pending, start] = useTransition();
  const write = (send: () => Promise<Response>) =>
    start(async () => {
      // A server that is gone answers nothing. The page says so soon enough: its change signal has dropped.
      const response = await send().catch(() => undefined);
      if (response?.ok) queryClient.setQueryData(tests.queryKey, await response.json());
    });
  return {
    ...data,
    pending,
    /** A run of these stories. Left out: of every story. */
    run: (storyIds?: StoryId[]) => write(() => run.$post({ json: { storyIds, wait: false } })),
    stop: () => write(() => stop.$post()),
    watch: (watching: boolean) => write(() => watch.$post({ json: { watching } })),
  };
}
