// A place in the author's code, opened in their editor. The dev server does it: Vite has an
// address for this, the one its own error overlay uses. A static build has no server, so there
// the manager shows the place as text.
import type { SourceLocation } from '../shared/contracts.ts';
import { usePage } from './context.tsx';

/**
 * Opens a file of the project, at a line when one is given. `undefined` where nothing can open
 * it: a part that offers this shows the place as text then.
 */
export function useOpenInEditor():
  | ((at: Pick<SourceLocation, 'file'> & Partial<SourceLocation>) => void)
  | undefined {
  const { live } = usePage();
  if (!live) return undefined;
  return ({ file, line, column }) => {
    // A file is named as a browser imports it: from the project's root, or `/@fs/` and its place on disk.
    const path = file.startsWith('/@fs/') ? file.slice('/@fs'.length) : file.replace(/^\//, '');
    void fetch(
      `/__open-in-editor?file=${encodeURIComponent([path, line, column].filter((part) => part !== undefined).join(':'))}`,
    );
  };
}
