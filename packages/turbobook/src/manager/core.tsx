// The core's own manager entry, in the shape an addon's has: its settings pages, and its tools.
// The canvas reads `zoom` and `viewport` and gives its frame that size, so they are the manager's
// and no story page is sent them. The story page paints `backgrounds` (`preview/globals.ts`), so
// that is a global. Background and viewport are Storybook's tools, with Storybook's globals: what
// they offer is the open story's parameters, so they are code (`components/core-tools.tsx`).
import { defineManagerAddon } from './addon.ts';
import { Backgrounds, Viewport } from './components/core-tools.tsx';
import About from './routes/about.tsx';
import Shortcuts from './routes/shortcuts.tsx';

const percent = (zoom: number) => ({ value: zoom, title: `${zoom * 100}%` });

export default defineManagerAddon({
  pages: [
    { path: 'settings/about', component: About },
    { path: 'settings/shortcuts', component: Shortcuts },
  ],
  tools: [
    {
      name: 'zoom',
      reader: 'manager',
      title: 'Zoom',
      dynamicTitle: true,
      default: 1,
      items: [0.5, 0.75, 1, 1.25, 1.5, 2].map(percent),
    },
    { name: 'backgrounds', reader: 'story', component: Backgrounds },
    { name: 'viewport', reader: 'manager', component: Viewport },
  ],
});
