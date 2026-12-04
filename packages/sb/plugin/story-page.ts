// A story is a page. This is that page: a root element and one script that imports the story file.
// Nothing about the project is injected. Which export to show is in the markup; args are in the URL.
import type { ServerApi } from '../src/shared/server-api.ts';

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The layouts of Storybook: `padded`, `centered` and `fullscreen`. */
const STYLE = `html,body{margin:0}
body.sb-padded{padding:1rem}
body.sb-centered{display:flex;justify-content:center;align-items:center;min-height:100vh;box-sizing:border-box;padding:1rem}`;

export async function storyPage(api: ServerApi, storyId: string, scriptUrl: (importPath: string) => string, head = '') {
  const story = (await api.index()).entries.get(storyId);
  if (story?.type !== 'story') return null;
  return `<!doctype html>
<html lang="en" data-story="${escape(story.exportName)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(`${story.title} / ${story.name}`)}</title>
<link rel="icon" href="data:,">
<style>${STYLE}</style>
${head}
</head>
<body>
<div id="storybook-root"></div>
<script type="module" src="${escape(scriptUrl(story.importPath))}"></script>
</body>
</html>`;
}
