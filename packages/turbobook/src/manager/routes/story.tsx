import { BottomBarIcon, CloseIcon, SidebarAltIcon } from '@storybook/icons';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, Outlet, useRouter } from '@tanstack/react-router';
import { useEffect, type CSSProperties } from 'react';

import { defineReport, reports, type FactFields } from '../../shared/contracts.ts';
import { resolveViewport } from '../../shared/toolbar.ts';
import { Resizer } from '../components/resizer.tsx';
import { StoryFrame } from '../components/story-frame.tsx';
import { Tool } from '../components/tool.tsx';
import { useBrandName, useManager } from '../context.tsx';
import { closeDrawer, movePanel, toggle } from '../layout.ts';
import { story as storyOf } from '../read.ts';
import { useReport } from '../reports.ts';
import { useReruns } from '../rerun.ts';
import { useParams, type LoaderArgs } from '../router.tsx';
import { leaveStory, useGlobal, type Search } from '../session.ts';

/** A story's page asks for the story. A panel under it that reads the same answer finds it there. */
export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.query(storyOf(params.storyId));

export default function StoryRoute() {
  const { storyId } = useParams();
  const { data: story } = useSuspenseQuery(storyOf(storyId));
  const { panels } = useManager();
  const reruns = useReruns();
  // A story's own globals last while it is the story that is open. By the time this runs the frame is given the next story.
  const router = useRouter();
  useEffect(() => () => leaveStory(router, storyId), [router, storyId]);
  const render = useReport(reports.render, story.id);
  // Two globals are about the frame and not about what is in it, so the canvas reads them: the size
  // of the frame and how far it is zoomed. The stylesheet does the rest. Every other global is the story's to read.
  // A value the story's code sets (`globals: { viewport: { value: 'mobile1' } }`) goes over the session's, as on the story page.
  const written = story.globals ?? {};
  const [held] = useGlobal<number>('zoom');
  const zoom = written.zoom ?? held;
  const [session] = useGlobal('viewport');
  const viewport = written.viewport ?? session;
  // The key the global names, among the story's options as the server read them from the text.
  const sized = story.parameters?.viewport?.disable
    ? undefined
    : resolveViewport(story.parameters?.viewport, viewport).size;
  const frame = {
    '--zoom': zoom,
    '--viewport-width': sized?.width,
    '--viewport-height': sized?.height,
  } as CSSProperties;

  const brandName = useBrandName();
  return (
    <div className="turbobook-story">
      <title>{`${story.title.split('/').at(-1)} - ${story.name} ⋅ ${brandName}`}</title>
      <div
        className="turbobook-canvas"
        style={frame}
        data-viewport={sized ? '' : undefined}
        data-testid="canvas"
      >
        {/* One frame for every story: the next story is a navigation of the page inside it. */}
        <StoryFrame
          storyId={story.id}
          title={`${story.title} / ${story.name}`}
          reruns={reruns}
          own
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
      {panels.length > 0 && (
        <section className="turbobook-panel" aria-label="Addons" data-testid="panel">
          <Resizer size="--panel-height" edge="top" min={100} label="Resize the addon panel" />
          <Resizer size="--panel-width" edge="left" min={270} label="Resize the addon panel" />
          <div className="border-border flex h-10 shrink-0 border-b">
            <nav className="flex min-w-0 flex-1 overflow-x-auto" aria-label="Addon panels">
              {panels.map((panel) => (
                // The rest of the query stays. A tab is the open one when its link is the page's own URL.
                <Link
                  key={panel.name}
                  to="."
                  search={(search: Search) => ({ ...search, panel: panel.name })}
                  activeOptions={{ exact: true }}
                  className="turbobook-tab"
                  replace
                  resetScroll={false}
                >
                  {panel.title}
                  {panel.fact && (
                    <Fact kind={panel.fact} storyId={storyId} known={story.facts[panel.fact]} />
                  )}
                </Link>
              ))}
            </nav>
            <div className="flex items-center gap-1 px-2">
              <Tool
                label="Move addon panel to the right"
                className="max-wide:hidden panel-right:hidden"
              >
                <button type="button" onClick={movePanel}>
                  <SidebarAltIcon />
                </button>
              </Tool>
              <Tool
                label="Move addon panel to the bottom"
                className="panel-right:wide:inline-flex hidden"
              >
                <button type="button" onClick={movePanel}>
                  <BottomBarIcon />
                </button>
              </Tool>
              {/* As part of the page, hiding the panel is a choice to remember. Closing its drawer is not. */}
              <Tool label="Hide addon panel" className="max-wide:hidden">
                <button type="button" onClick={() => toggle('panel')}>
                  <CloseIcon />
                </button>
              </Tool>
              <Tool label="Close addon panel" className="wide:hidden">
                <button type="button" onClick={closeDrawer}>
                  <CloseIcon />
                </button>
              </Tool>
            </div>
          </div>
          {/* `relative`: what a panel positions by itself (a text for a screen reader is) is laid out against what scrolls, and is cut off with it. Against anything further out it would stick out under the page, and the page itself would scroll. */}
          <div className="relative min-h-0 flex-1 overflow-auto">
            <Outlet />
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * What a tab says about its panel's fact without the panel being open: how many, and how it went.
 * The story page of this tab says it when its run has; until then it is what the server's run said.
 * Its place is there from the start, also while nothing is known: a result that arrives after the
 * first paint moves no tab.
 */
function Fact({ kind, storyId, known }: { kind: string; storyId: string; known?: FactFields }) {
  const { status, count } = useReport(defineReport<FactFields>(kind), storyId) ?? known ?? {};
  const said = status !== undefined || count !== undefined;
  const words = [count, status === 'success' ? 'passed' : status === 'error' ? 'failed' : status]
    .filter((part) => part !== undefined)
    .join(' ');
  return (
    <span
      className="turbobook-fact"
      data-status={status}
      data-testid={said ? 'tab-fact' : undefined}
      aria-label={said ? words : undefined}
      aria-hidden={!said || undefined}
    >
      {count ?? ''}
    </span>
  );
}
