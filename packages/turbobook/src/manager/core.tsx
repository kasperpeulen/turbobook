// The core's own manager entry, in the shape an addon's has: its settings pages, and its tools.
// The canvas reads `zoom` and `viewport` and gives its frame that size, so they are the manager's
// and no story page is sent them. The story page paints `grid` and `background` (`preview/globals.ts`),
// so those are globals. The value of an item is what its reader needs: no list of names has to be
// known on the other side.
import {
  BrowserIcon,
  GridIcon,
  GrowIcon,
  MobileIcon,
  PhotoIcon,
  TabletIcon,
} from '@storybook/icons';

import { defineManagerAddon } from './addon.ts';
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
    { name: 'grid', reader: 'story', title: 'Grid', icon: GridIcon },
    {
      name: 'background',
      reader: 'story',
      title: 'Background',
      icon: PhotoIcon,
      items: [
        { value: '#f8f8f8', title: 'Light' },
        { value: '#333333', title: 'Dark' },
      ],
    },
    {
      name: 'viewport',
      reader: 'manager',
      title: 'Viewport',
      icon: GrowIcon,
      dynamicTitle: true,
      items: [
        { value: { width: 320, height: 568 }, title: 'Small mobile', icon: MobileIcon },
        { value: { width: 414, height: 896 }, title: 'Large mobile', icon: MobileIcon },
        { value: { width: 834, height: 1112 }, title: 'Tablet', icon: TabletIcon },
        { value: { width: 1280, height: 1024 }, title: 'Desktop', icon: BrowserIcon },
      ],
    },
  ],
});
