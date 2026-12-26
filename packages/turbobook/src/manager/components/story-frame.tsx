import { useNavigate } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import {
  FRAME_GAP_MS,
  reports,
  SHOWN_ONLY,
  storyPageUrl,
  type StoryId,
} from '../../shared/contracts.ts';
import { rerunPage, showPage } from '../../shared/navigate.ts';
import { useManager } from '../context.tsx';
import { listen, record, useReport } from '../reports.ts';
import { useLinkSearch, usePageState } from '../session.ts';

type Props = {
  storyId: string;
  title: string;
  /** How often the story was asked to run again as it is. A higher number runs it again. */
  reruns?: number;
  /** The frame shows the story that is open, so it gets that story's own globals too (the canvas). */
  own?: boolean;
  /** The frame is out of sight. Its story stays as it is, and is not the one that anyone reads about. */
  aside?: boolean;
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

/** What a story page says of its height (`reports.height`). */
type Said = { height: number; width: number; window: number };
/** The height of a frame, and the last its story said of it. `guessed`: the height may be another story's than the one of now. */
type Sized = { storyId: StoryId; height?: number; guessed?: boolean; seen?: Said };

/** What a frame gets when no browser has measured its story yet. */
const DEFAULT_HEIGHT = 120;
/**
 * How long a frame goes along with its story after something happened to that: it was shown, or got
 * another arg or another width. Whatever makes a story change its height after that, a frame that
 * makes its own story taller (a transition to `100vh`) is not one that grows without end.
 */
const SETTLE_MS = 1000;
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
  aside = false,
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
  // A link is followed from where this frame is now, not from where it was when it started listening.
  const show = useEffectEvent(useShowStory(storyId));

  useEffect(() => {
    const element = frame.current!;
    const page = element.contentWindow!;
    // Joined once for the frame, with the story it was first sent to. A later one it is told (`shows`).
    const joined = (heard.current = listen(page, sent.current.storyId, show));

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
        doc = page.__turbobookPage?.doc;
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
    // Out of sight it shows what it shows. It hears of the rest once it is back.
    if (aside) {
      // Nor does it keep the keys that someone presses on the page they see.
      frame.current?.blur();
      return void heard.current?.aside(true);
    }
    heard.current?.aside(false);
    if (sent.current.url === url && sent.current.reruns === reruns) return;
    let timer: ReturnType<typeof setTimeout>;
    const go = () => {
      const page = frame.current?.contentWindow;
      if (!page) return;
      heard.current?.shows(storyId, own);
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
  }, [url, reruns, storyId, aside, own]);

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
  const reported = useReport(reports.height, storyId);
  const start = (): Sized => {
    if (known === undefined) return { storyId };
    const before = measured.get(storyId);
    return {
      storyId,
      height: before ?? (known === 'unknown' ? DEFAULT_HEIGHT : known),
      guessed: before !== undefined || known === 'unknown',
    };
  };
  let [sized, setSized] = useState(start);
  // The frame was given another story: it starts at that story's height.
  if (sized.storyId !== storyId) setSized((sized = start()));
  // Another run, as after a save: what the story is now can have another height.
  else if (phase === 'loading' && sized.seen && !sized.guessed)
    setSized((sized = { ...sized, guessed: true }));
  const { height, guessed, seen } = sized;
  const happened = useRef(0);
  useEffect(() => void (happened.current = performance.now()), [url, phase]);
  useEffect(() => {
    // A zoomed story is laid out at another width, so the height it reports is not its own: it is not kept.
    if (height === undefined || scale !== 1 || !reported || reported === seen) return;
    // Another frame of the page can show the same story, zoomed. (A browser may round the two another way.)
    if (Math.abs(reported.width - frame.current!.clientWidth) > 1) return;
    const sameWidth = seen?.width === reported.width;
    if (!sameWidth) happened.current = performance.now();
    // Another height with another window: the story follows its frame (`100vh` and a margin), and a
    // frame that followed the story would grow without end.
    const stays =
      (seen?.height === reported.height && reported.height >= height) ||
      (sameWidth && seen.window !== reported.window) ||
      performance.now() - happened.current > SETTLE_MS;
    if (!stays) measured.set(storyId, reported.height);
    // What is on screen does not move, unless the story would be cut off. A guess is put right, and
    // so is a frame whose end is below the viewport, or that got another width.
    const { top, bottom } = frame.current!.getBoundingClientRect();
    const exact =
      guessed ||
      (seen && !sameWidth) ||
      Math.min(bottom, top + reported.height) >= window.innerHeight;
    setSized({
      storyId,
      height: stays ? height : exact ? reported.height : Math.max(height, reported.height),
      seen: reported,
    });
  }, [storyId, reported, scale, height, guessed, seen]);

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
      data-story-frame={aside ? undefined : storyId}
      {...(height !== undefined && { loading: 'lazy' as const, height: inner })}
    />
  );
}

/** Has the page in the canvas fetch a story that may be next. It does not run. */
export function preloadStory(storyId: StoryId) {
  const canvas = document.querySelector<HTMLIFrameElement>('.turbobook-canvas iframe');
  try {
    canvas?.contentWindow?.__turbobookPage?.preload?.(storyId);
  } catch {
    // A story that left for another origin.
  }
}

/**
 * A story page that asks to show another story: a navigation of the manager, with an entry in its
 * history, with the panel that is open. The router is used here and nowhere else in this file.
 */
function useShowStory(storyId: string) {
  const navigate = useNavigate();
  const linkSearch = useLinkSearch();
  return (next: StoryId) => {
    if (next === storyId) return;
    // The panel that is open stays open: it is in the query, which a link to a story keeps.
    void navigate({ to: `/story/${next}`, search: linkSearch(next) });
  };
}
