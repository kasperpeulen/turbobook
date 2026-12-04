import { defineManagerAddon } from 'turbobook/manager';

import DocsPage, { loader } from './docs.tsx';

export default defineManagerAddon({
  pages: [{ path: 'docs/$docsId', component: DocsPage, loader }],
});
