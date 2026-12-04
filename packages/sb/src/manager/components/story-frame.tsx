import { useEffect, useRef, useState } from 'react';

import { storyPageUrl } from '../../shared/contracts.ts';
import { useManager } from '../context.tsx';
import { record, resetFrame, type PreviewMessage } from '../preview-store.ts';
import { usePageState } from '../session.ts';

type Props = {
  storyId: string;
  title: string;
  /**
   * The frame is as tall as its story (docs). The value is the height the server knows, if any.
   * Without this prop the frame fills its container (canvas).
   */
  height?: number | 'unknown';
  /** Called once the story has painted, or has failed to. */
  onReady?: () => void;
  /** The frame loads out of sight, behind the story that is on screen. */
  loading?: boolean;
  className?: string;
};

/** What a frame gets when no browser has measured its story yet. */
const DEFAULT_HEIGHT = 120;
/** Heights measured in this session. They are newer than what the server said when it rendered the page. */
const measured = new Map<string, number>();

/**
 * A story is a page, and this is the frame around that page. The frame is loaded once per story;
 * after that, new args and globals are sent to the page as its next URL, so typing does not reload it.
 */
export function StoryFrame({ storyId, title, height: known, onReady, loading, className }: Props) {
  const { basename } = useManager();
  const frame = useRef<HTMLIFrameElement>(null);
  // The story page's URL is its whole input: the session's globals, and the args it holds for this story.
  const url = storyPageUrl(basename, usePageState(storyId));
  // The `src` the frame was created with. It only changes with the story.
  const created = useRef({ storyId, url });
  if (created.current.storyId !== storyId) created.current = { storyId, url };
  const sent = useRef(created.current.url);
  const [height, setHeight] = useState(() => (known === undefined ? undefined : (measured.get(storyId) ?? (known === 'unknown' ? DEFAULT_HEIGHT : known))));
  const ready = useRef(onReady);
  ready.current = onReady;

  const send = (next: string) => {
    if (sent.current === next) return;
    sent.current = next;
    frame.current?.contentWindow?.postMessage({ sb: 1, type: 'url', url: next }, location.origin);
  };

  useEffect(() => {
    sent.current = created.current.url;
    const onMessage = (event: MessageEvent<PreviewMessage & { sb?: number }>) => {
      const element = frame.current;
      if (!element || event.source !== element.contentWindow || event.data?.sb !== 1) return;
      const message = event.data;
      // A key pressed in the story is pressed again here, where the shortcuts listen.
      if (message.type === 'key') return void window.dispatchEvent(new KeyboardEvent('keydown', message));
      if (message.type !== 'height') {
        record(storyId, message);
        if (message.type === 'rendered' || message.type === 'error') ready.current?.();
        return;
      }
      if (known === undefined) return;
      measured.set(storyId, message.height);
      // The server puts this height in the next page it renders, so that page is right from the start.
      if (window.__sb.live && message.height !== known) {
        fetch(`${basename}/_heights`, { method: 'POST', body: JSON.stringify({ id: storyId, height: message.height }) }).catch(() => {});
      }
      // What is on screen does not move. A frame that was never seen (it is below the viewport) can still become right.
      if (element.getBoundingClientRect().top >= window.innerHeight) setHeight(message.height);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      resetFrame(storyId);
    };
  }, [storyId]);

  useEffect(() => send(url), [url]);

  return (
    <iframe
      ref={frame}
      key={storyId}
      title={title}
      src={created.current.url}
      // The story may still be loading when the first edit arrives, and a page that is loading does not listen yet.
      // What has loaded is the URL the frame was created with; from there it gets the latest one.
      onLoad={() => {
        sent.current = created.current.url;
        send(url);
      }}
      className={className}
      data-story-frame={storyId}
      data-loading={loading || undefined}
      {...(height !== undefined && { loading: 'lazy' as const, height })}
    />
  );
}
