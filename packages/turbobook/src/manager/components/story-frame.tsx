import { useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import {
  decodeValue,
  FRAME_GAP_MS,
  reports,
  SHOWN_ONLY,
  storyPageUrl,
  type Args,
  type Up,
} from '../../shared/contracts.ts';
import { rerunPage, showPage } from '../../shared/navigate.ts';
import { useManager } from '../context.tsx';
import { listen, record, useReport } from '../reports.ts';
import { useArgs, useLinkSearch, usePageState, useSetGlobals } from '../session.ts';

type Props = {
  storyId: string;
  title: string;
  /** How often the story was asked to run again as it is. A higher number runs it again. */
  reruns?: number;
  /** The frame shows the story that is open, so it gets that story's own globals too (the canvas). */
  own?: boolean;
  /** The story is there to be read: it is shown, and its test does not run (a docs page). */
  shownOnly?: boolean;
  /**
   * The frame is as tall as its story (docs). The value is the height the server knows, if any.
   * Without this prop the frame fills its container (canvas).
   */
  height?: number | 'unknown';
  /**
   * How far the story is zoomed out, as Storybook's docs have it: 0.8 shows it larger, 1.25
   * smaller. Only for a frame as tall as its story, and the frame stays that tall: what is shown is
   * scaled, and nothing around the frame moves.
   */
  scale?: number;
  className?: string;
};

/** What a frame gets when no browser has measured its story yet. */
const DEFAULT_HEIGHT = 120;
/** Heights measured in this session. They are newer than what the server said when it rendered the page. */
const measured = new Map<string, number>();
/** A page that loaded and has not reported after this long is not a story page that works. */
const SILENT_AFTER_MS = 2000;

const isBlank = (page: Window) => {
  try {
    return page.location.href === 'about:blank';
  } catch {
    // A page on another origin: something has loaded.
    return false;
  }
};

/** What is pressed and not typed in or read: a button, a link, and the toggles, which Base UI makes of a `span`. */
const PRESSED = 'a, button, [role=checkbox], [role=radio], [role=switch]';

/**
 * The one frame around a story page, for the canvas and for docs. It is created with the URL of its
 * first state and lives on: every later state (other args, other globals, another story) is a
 * navigation of the page inside it, which that page takes without loading again when it can.
 * So a frame is not tied to a story. Give it another `storyId` and it shows that story: a list of
 * frames that keeps its keys while its stories change is a pool.
 */
export function StoryFrame({
  storyId,
  title,
  reruns = 0,
  own,
  shownOnly,
  height: known,
  scale = 1,
  className,
}: Props) {
  const { basename } = useManager();
  const frame = useRef<HTMLIFrameElement>(null);
  // The story page's URL is its whole input: the session's globals, and the args it holds for this story.
  const state = usePageState(storyId, { own });
  const url = storyPageUrl(
    basename,
    shownOnly ? { ...state, globals: { ...state.globals, [SHOWN_ONLY]: true } } : state,
  );
  const [src, setSrc] = useState(url);
  const sent = useRef({ url, reruns, storyId, at: 0 });
  const heard = useRef<ReturnType<typeof listen>>(undefined);
  // What a page asks for is answered with what this frame holds now, not with what it held when it started listening.
  const answer = useProposals(storyId);
  const propose = useEffectEvent(answer);

  useEffect(() => {
    const element = frame.current!;
    const page = element.contentWindow!;
    // Joined once for the frame, with the story it was first sent to. A later one it is told (`shows`).
    const joined = (heard.current = listen(page, sent.current.storyId, (message) => {
      if (message.type === 'propose') propose(message);
    }));

    // A document that loads is owed a report. One that stays silent is not a story page that works:
    // the story navigated itself away and was reloaded there, or the server answered with something
    // else. The frame is sent to the story once more, and then the story has failed.
    let retried = false;
    let timer: ReturnType<typeof setTimeout>;
    const loaded = () => {
      clearTimeout(timer);
      // The id a story page gives its document (`fail.ts`). A page that is no story page has none,
      // and need not be waited for. A page on another origin cannot be asked.
      let doc: string | undefined;
      try {
        doc = (page as Window & { __turbobookPage?: { doc: string } }).__turbobookPage?.doc;
      } catch {
        return;
      }
      timer = setTimeout(
        () => {
          if (doc && joined.doc() === doc) return void (retried = false);
          if (retried)
            return record(reports.render, sent.current.storyId, {
              phase: 'failed',
              status: 'error',
              error: { message: 'The story page loaded, and reported nothing.' },
            });
          retried = true;
          page.location.replace(sent.current.url);
        },
        doc ? SILENT_AFTER_MS : 0,
      );
    };
    element.addEventListener('load', loaded);
    // The page may have loaded before this script did.
    if (!isBlank(page) && element.contentDocument?.readyState === 'complete') loaded();
    return () => {
      clearTimeout(timer);
      element.removeEventListener('load', loaded);
      joined.leave();
    };
  }, []);

  // A browser drops navigations of a window past 200 in ten seconds, and says nothing. So a frame is
  // navigated at most once per gap, and the last state always goes: a slider that is dragged is
  // thinned out, and keys typed by hand are further apart than a gap, so none of them waits.
  useEffect(() => {
    if (sent.current.url === url && sent.current.reruns === reruns) return;
    let timer: ReturnType<typeof setTimeout>;
    const go = () => {
      const page = frame.current?.contentWindow;
      if (!page) return;
      heard.current?.shows(storyId);
      const last = sent.current;
      // A frame that has not loaded anything yet (it is lazy, and out of sight) just gets another address to load.
      if (isBlank(page)) setSrc(url);
      else if (last.url !== url) showPage(page, url);
      else rerunPage(page, url);
      // Another state of the same story and a rerun, asked for in one gap: the rerun follows a gap later.
      const owed =
        last.url !== url && last.storyId === storyId && !isBlank(page) && last.reruns !== reruns;
      sent.current = { url, reruns: owed ? last.reruns : reruns, storyId, at: performance.now() };
      if (owed) timer = setTimeout(go, FRAME_GAP_MS);
    };
    const wait = sent.current.at + FRAME_GAP_MS - performance.now();
    if (wait <= 0) go();
    // Another state before this fires takes its place.
    else timer = setTimeout(go, wait);
    return () => clearTimeout(timer);
  }, [url, reruns, storyId]);

  // A story that is running keeps the focus it has. A play function types into whatever has the
  // focus in its page, and a browser has one focus: when the manager's document takes it, the page
  // in the frame has no focused element any more, the rest of the keys go nowhere, and the test
  // fails for no reason of its own. So while a run is under way and the focus is in this frame, a
  // press on something of the manager that is pressed (a button, a link, a toggle) takes no focus:
  // the click still happens. A run can last (the debugger holds it, a play function waits), so
  // every other press is left as it is: text can be selected, and someone who clicks in a field
  // means to type there.
  const phase = useReport(reports.render, storyId)?.phase;
  const running = phase === 'loading' || phase === 'rendered';
  useEffect(() => {
    if (!running) return;
    const keep = (event: MouseEvent) => {
      if (document.activeElement === frame.current && (event.target as Element).closest(PRESSED))
        event.preventDefault();
    };
    document.addEventListener('mousedown', keep, true);
    return () => document.removeEventListener('mousedown', keep, true);
  }, [running]);

  // Docs: the frame is as tall as its story.
  const reported = useReport(reports.height, storyId)?.height;
  const start = () =>
    known === undefined
      ? undefined
      : (measured.get(storyId) ?? (known === 'unknown' ? DEFAULT_HEIGHT : known));
  let [sized, setSized] = useState(() => ({ storyId, height: start() }));
  // The frame was given another story: it starts at that story's height.
  if (sized.storyId !== storyId) setSized((sized = { storyId, height: start() }));
  const { height } = sized;
  useEffect(() => {
    // A zoomed story is laid out at another width, so the height it reports is not its own: it is not kept.
    if (known === undefined || reported === undefined || scale !== 1) return;
    measured.set(storyId, reported);
    // What is on screen does not move. A frame that was never seen (it is below the viewport) can still become right.
    if (frame.current!.getBoundingClientRect().top >= window.innerHeight)
      setSized({ storyId, height: reported });
  }, [storyId, reported, scale, known]);

  // Zoomed: the page inside is `scale` times the frame's size, drawn at `1 / scale`. A margin gives back the height the scaling took, or takes what it added.
  // In whole pixels, as a frame's height is: the margin is then exactly what the frame is short of, or over.
  const inner = height === undefined ? undefined : Math.round(height * scale);
  const zoomed =
    height !== undefined && inner !== undefined && scale !== 1
      ? {
          width: `${scale * 100}%`,
          transform: `scale(${1 / scale})`,
          transformOrigin: '0 0',
          marginBottom: height - inner,
        }
      : undefined;
  return (
    <iframe
      ref={frame}
      title={title}
      src={src}
      className={className}
      style={zoomed}
      data-story-frame={storyId}
      {...(height !== undefined && { loading: 'lazy' as const, height: inner })}
    />
  );
}

/**
 * What a story page asks for goes to the session, which holds it, and comes back to the page as
 * its next URL. A link to another story is a navigation of the manager. The router is used here
 * and nowhere else in this file.
 */
function useProposals(storyId: string) {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const linkSearch = useLinkSearch();
  const [args, setArgs, resetArgs] = useArgs(storyId);
  const setGlobals = useSetGlobals();
  return ({ state, history }: Extract<Up, { type: 'propose' }>) => {
    if (state.storyId && state.storyId !== storyId) {
      // On a story, the panel that is open stays open.
      const next = pathname.startsWith(`/story/${storyId}`)
        ? pathname.replace(`/story/${storyId}`, `/story/${state.storyId}`)
        : `/story/${state.storyId}`;
      return void navigate({
        to: next,
        search: linkSearch(state.storyId),
        replace: history === 'replace',
      });
    }
    if (state.globals) setGlobals(decodeValue(state.globals) as Args);
    if (state.args) {
      // A story's args come whole: what is not among them is dropped.
      const asked = decodeValue(state.args) as Args;
      const dropped = Object.keys(args).filter((name) => !(name in asked));
      if (dropped.length > 0) resetArgs(dropped);
      setArgs(asked);
    }
  };
}
