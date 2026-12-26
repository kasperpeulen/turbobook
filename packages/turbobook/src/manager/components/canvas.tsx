import { useQuery } from '@tanstack/react-query';
import { useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { useEffect, useState, type CSSProperties } from 'react';

import { reports } from '../../shared/contracts.ts';
import { resolveViewport } from '../../shared/toolbar.ts';
import { story as storyOf } from '../read.ts';
import { forgetLeft, useReport } from '../reports.ts';
import { useReruns } from '../rerun.ts';
import { leaveStory, useGlobal } from '../session.ts';
import { StoryFrame } from './story-frame.tsx';

/** The story whose page is at this address. */
const storyAt = (location?: { pathname: string }) => {
  const id = /^\/story\/([^/]+)\/?$/.exec(location?.pathname ?? '')?.[1];
  return id && decodeURIComponent(id);
};

/** How long a page without a story is on screen before its canvas gets one. */
const AHEAD_MS = 1000;

/**
 * The canvas: the story that is open, in the one frame there is for every story. It is a part of the
 * shell and not of the story's page, because a frame that leaves the document starts all over, and
 * no browser but Chrome can move one: so it stays while a docs page is open, out of sight, and a
 * story opens in a page that is there already. For the same reason it has one before the first is
 * asked for (`first`), once the page that is open has had its time.
 *
 * It shows the story the router is on its way to. The panels wait for what the server says of that
 * story, and the story itself does not.
 */
export function Canvas({ first }: { first?: string }) {
  const next = useLocation({ select: storyAt });
  // On the way to another page the story stays until that page is there.
  const here = useRouterState({ select: (state) => storyAt(state.resolvedLocation) });
  const open = next ?? here;
  // The panels follow once their answers are there. Until then they show what the last story said.
  useEffect(forgetLeft, [here]);
  const [last, setLast] = useState(open);
  if (open !== undefined && open !== last) setLast(open);
  const [ahead, setAhead] = useState(false);
  useEffect(() => {
    const timer = setTimeout(setAhead, AHEAD_MS, true);
    return () => clearTimeout(timer);
  }, []);
  const storyId = last ?? (ahead ? first : undefined);
  if (storyId === undefined) return null;
  return (
    <Story
      storyId={storyId}
      open={open !== undefined}
      opened={last !== undefined}
      arrived={here !== undefined}
    />
  );
}

type Props = {
  storyId: string;
  /** A story is open, or on its way. */
  open: boolean;
  /** Someone opened a story. Until then the canvas only shows one: its test would take the focus. */
  opened: boolean;
  /** The router is at a story. Until then another page is on screen. */
  arrived: boolean;
};

function Story({ storyId, open, opened, arrived }: Props) {
  // Not suspended: the frame is on its way by the time this is here.
  const { data: story } = useQuery(storyOf(storyId));
  // The page says it when there is no such story.
  const isMissing = useRouterState({
    select: ({ matches }) =>
      matches.some(
        ({ params, status }) =>
          (params as { storyId?: string }).storyId === storyId &&
          (status === 'notFound' || status === 'error'),
      ),
  });
  const reruns = useReruns();
  // A story's own globals last while it is the story that is open. By the time this runs the frame is given the next story.
  const router = useRouter();
  useEffect(() => (open ? () => leaveStory(router, storyId) : undefined), [router, storyId, open]);
  const render = useReport(reports.render, storyId);
  // Two globals are about the frame and not about what is in it, so the canvas reads them: the size
  // of the frame and how far it is zoomed. The stylesheet does the rest. Every other global is the story's to read.
  // A value the story's code sets (`globals: { viewport: { value: 'mobile1' } }`) goes over the session's, as on the story page.
  const written = story?.globals ?? {};
  const [held] = useGlobal<number>('zoom');
  const zoom = written.zoom ?? held;
  const [session] = useGlobal('viewport');
  const viewport = written.viewport ?? session;
  // The key the global names, among the story's options as the server read them from the text.
  const sized = story?.parameters?.viewport?.disable
    ? undefined
    : resolveViewport(story?.parameters?.viewport, viewport).size;
  const frame = {
    '--zoom': zoom,
    '--viewport-width': sized?.width,
    '--viewport-height': sized?.height,
  } as CSSProperties;
  const shown = open && !isMissing;
  // The story is on its way before that, behind the page that is on screen.
  const inSight = shown && arrived;
  // The first frame waits until the story is known to be there: what a static host has at another address is the manager.
  const [known, setKnown] = useState(story !== undefined);
  if (!known && story) setKnown(true);
  if (!known) return null;
  return (
    <div
      className="turbobook-canvas"
      style={frame}
      data-viewport={sized ? '' : undefined}
      data-testid={shown ? 'canvas' : undefined}
      data-aside={inSight ? undefined : ''}
    >
      {/* One frame for every story: the next story is a navigation of the page inside it. */}
      <StoryFrame
        storyId={storyId}
        title={story ? `${story.title} / ${story.name}` : 'Story'}
        reruns={reruns}
        own
        shownOnly={!opened}
        aside={!shown}
      />
      {/* Shown only when something went wrong. */}
      {render?.phase === 'failed' && (
        <span
          className="bg-background text-destructive border-border absolute top-2 right-2 rounded-md border px-2 py-1 text-[12px] font-bold shadow-sm"
          data-testid="story-status"
          title={render.error?.message}
        >
          Story failed
        </span>
      )}
    </div>
  );
}
