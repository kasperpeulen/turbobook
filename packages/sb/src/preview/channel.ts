/**
 * The whole preview-to-manager protocol: one `postMessage` to the parent window.
 * A story page that is opened on its own has no parent and sends nothing.
 */
export type PreviewMessage =
  | { type: 'rendered'; ms: number }
  | { type: 'height'; height: number }
  | { type: 'action'; name: string; args: unknown[] }
  | { type: 'error'; message: string }
  | ({ type: 'key' } & Pick<KeyboardEvent, 'key' | 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>);

export function emit(message: PreviewMessage) {
  if (window.parent !== window) {
    window.parent.postMessage({ sb: 1, ...message }, window.location.origin);
  }
}
