// A story is a page. This is that page: a root element and one script that imports the story file.
// Nothing about the project is injected. Which export to show is in the markup; args are in the URL.
import type { ServerApi } from '../src/shared/server-api.ts';

/** The module id of a story page's script: the story file, and the few lines that show one of its stories. */
export const STORY = 'virtual:sb/story:';

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The layouts of Storybook: `padded`, `centered` and `fullscreen`. */
const STYLE = `html,body{margin:0}
body.sb-padded{padding:1rem}
body.sb-centered{display:flex;justify-content:center;align-items:center;min-height:100vh;box-sizing:border-box;padding:1rem}
.sb-error{margin:0;padding:1rem;color:#c23400;font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap}`;

/**
 * A story file that throws before anything has rendered, or whose script does not arrive, never gets
 * to report that itself. This script is there before it: it puts the error on the page and tells the
 * manager. (A file that does not compile in dev never gets this page: Vite answers with its own.)
 * Once the story is on the page, its errors are its own. The message is the `error` of
 * `preview/channel.ts`, written out by hand: nothing can be imported here.
 */
const ON_LOAD_ERROR = `addEventListener('error',function(event){
var root=document.getElementById('storybook-root'),script=event.target.tagName==='SCRIPT';
if(!root||root.hasChildNodes()||!(script||event.target===window))return;
var message=script?'The story file could not be loaded. The browser console says why.':String(event.error&&event.error.stack||event.message);
root.appendChild(document.createElement('pre')).className='sb-error';
root.firstChild.textContent=message;
if(parent!==window)parent.postMessage({sb:1,type:'error',message:message},location.origin);
},true);`;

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
<script>${ON_LOAD_ERROR}</script>
${head}
</head>
<body>
<div id="storybook-root"></div>
<script type="module" src="${escape(scriptUrl(story.importPath))}"></script>
</body>
</html>`;
}
