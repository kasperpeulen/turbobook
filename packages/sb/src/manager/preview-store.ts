// What the open story pages have told the manager. It is plain memory: loaders read it, and a
// message from a story page ends in `router.revalidate()`, so the routes that show it render again.
export type ActionEvent = { id: number; name: string; args: unknown[]; at: number };
export type FrameState = { actions: ActionEvent[]; renderedMs?: number; error?: string; height?: number };
export type PreviewMessage =
  | { type: 'rendered'; ms: number }
  | { type: 'height'; height: number }
  | { type: 'action'; name: string; args: unknown[] }
  | { type: 'error'; message: string }
  | ({ type: 'key' } & KeyboardEventInit);

const frames = new Map<string, FrameState>();
let revalidate = () => {};
let scheduled = false;
let nextId = 1;

export const previewState = (storyId: string): FrameState => frames.get(storyId) ?? { actions: [] };
export const onPreviewChange = (callback: () => void) => void (revalidate = callback);

function changed() {
  if (scheduled) return;
  scheduled = true;
  // A story can fire many actions in one task. They become one revalidation.
  queueMicrotask(() => {
    scheduled = false;
    revalidate();
  });
}

export function resetFrame(storyId: string) {
  if (frames.delete(storyId)) changed();
}

export function clearActions(storyId: string) {
  frames.set(storyId, { ...previewState(storyId), actions: [] });
  changed();
}

export function record(storyId: string, message: PreviewMessage) {
  const state = previewState(storyId);
  if (message.type === 'action') {
    frames.set(storyId, { ...state, actions: [...state.actions, { id: nextId++, name: message.name, args: message.args, at: Date.now() }] });
  } else if (message.type === 'rendered') {
    frames.set(storyId, { ...state, renderedMs: message.ms, error: undefined });
  } else if (message.type === 'error') {
    frames.set(storyId, { ...state, error: message.message });
  } else {
    return;
  }
  changed();
}
