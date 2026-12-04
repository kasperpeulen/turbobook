// The stylesheet of a document a story runs in: the story page's, and a test's page. Storybook's
// layouts (`padded`, `centered`, `fullscreen`), which decide a story's place and so its height, and
// how the page writes an error.
export const STYLE = `html,body{margin:0}
body.turbobook-padded{padding:1rem}
body.turbobook-centered{display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:100vh;box-sizing:border-box;padding:1rem}
#turbobook-error{margin:0;padding:1rem;color:#c23400;font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap}
#turbobook-error.under{margin-top:1rem;border-top:1px solid #f3b9a7;background:#fff5f2}`;
