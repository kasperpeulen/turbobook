import { useEffect, useRef, useState } from 'react';

import { useManager } from '../context.tsx';
import { record, resetFrame, type PreviewMessage } from '../preview-store.ts';

type Props = {
  storyId: string;
  title: string;
  /** Args that replace the story's own. They are part of the story page's URL. */
  args?: Record<string, unknown>;
  /** Size the frame to the story (docs). Without it the frame fills its container (canvas). */
  autoHeight?: boolean;
  className?: string;
};

export const storyUrl = (basename: string, storyId: string, args?: Record<string, unknown>) =>
  `${basename}/preview/${storyId}${args && Object.keys(args).length > 0 ? `?args=${encodeURIComponent(JSON.stringify(args))}` : ''}`;

/**
 * A story is a page, and this is the frame around that page. The frame is loaded once per story;
 * after that, new args are sent to the page as its next URL, so typing does not reload it.
 */
export function StoryFrame({ storyId, title, args, autoHeight, className }: Props) {
  const { basename } = useManager();
  const frame = useRef<HTMLIFrameElement>(null);
  const url = storyUrl(basename, storyId, args);
  // The `src` the frame was created with. It only changes with the story.
  const created = useRef({ storyId, url });
  if (created.current.storyId !== storyId) created.current = { storyId, url };
  const sent = useRef(created.current.url);
  const [height, setHeight] = useState<number>();

  const send = (next: string) => {
    if (sent.current === next) return;
    sent.current = next;
    frame.current?.contentWindow?.postMessage({ sb: 1, type: 'url', url: next }, location.origin);
  };

  useEffect(() => {
    sent.current = created.current.url;
    const onMessage = (event: MessageEvent<PreviewMessage & { sb?: number }>) => {
      if (event.source !== frame.current?.contentWindow || event.data?.sb !== 1) return;
      if (event.data.type === 'height') setHeight(event.data.height);
      else record(storyId, event.data);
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
      // The story may still be loading when the first edit arrives. Its page reports in, and gets the latest URL then.
      onLoad={() => send(url)}
      className={className}
      data-story-frame={storyId}
      {...(autoHeight && { loading: 'lazy' as const, height: height ?? 120 })}
    />
  );
}
