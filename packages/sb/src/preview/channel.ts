/**
 * The whole preview-to-manager protocol: one `postMessage` to the parent window.
 * A story page that is opened on its own has no parent and sends nothing.
 */
import type { Json, ReportDef, Run, Up } from '../shared/contracts.ts';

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

/**
 * A report, as the contracts define it. It goes to the parent also when the page is its own parent:
 * that is how a host that is not the manager (the server's collector) hears it.
 * `value` is already encoded (`encodeValue`): what crosses is JSON.
 */
export function report<T>(run: Run, def: ReportDef<T>, value: Json) {
  window.parent.postMessage({ sb: 2, type: 'report', ...run, kind: def.kind, scope: def.scope, mode: def.mode, value } satisfies Up, '*');
}
