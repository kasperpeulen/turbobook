// The core's own manager entry, in the shape an addon's has: its settings pages, and its tools.
// The canvas reads `zoom` and `viewport` and gives its frame that size, so they are the manager's
// and no story page is sent them. The story page paints `backgrounds` (`preview/globals.ts`), so
// that is a global. Background and viewport are Storybook's tools, with Storybook's globals: what
// they offer is the open story's parameters, so they are code (`components/core-tools.tsx`).
import { defineManagerAddon } from './addon.ts';
import { Backgrounds, Viewport } from './components/core-tools.tsx';
import { Zoom } from './components/zoom.tsx';
import About from './routes/about.tsx';
import Shortcuts from './routes/shortcuts.tsx';

export default defineManagerAddon({
  pages: [
    { path: 'settings/about', component: About },
    { path: 'settings/shortcuts', component: Shortcuts },
  ],
  tools: [
    // A field and keys, as Storybook's: code too (`components/zoom.tsx`).
    { name: 'zoom', reader: 'manager', component: Zoom },
    { name: 'backgrounds', reader: 'story', component: Backgrounds },
    { name: 'viewport', reader: 'manager', component: Viewport },
  ],
});
