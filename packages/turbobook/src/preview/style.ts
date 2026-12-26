// The stylesheet of a document a story runs in: the story page's, and a test's page. Storybook's
// layouts (`padded`, `centered`, `fullscreen`), which decide a story's place and so its height, and
// how the page writes an error. And a font to read, for what the project gives none: a diagram on a
// docs page. It is in the first layer of the page, so any rule of the project goes over it, also one
// in a layer, as Tailwind's are.
/** The view transition from one whole app to the next (`hold` of `page.ts`): one is there, and then the other. */
export const HOLD = 'turbobook-next';
export const STYLE = `@layer turbobook{html{font:1rem/1.5 system-ui,sans-serif}}
html,body{margin:0}
body.turbobook-padded{padding:1rem}
body.turbobook-centered{display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:100vh;box-sizing:border-box;padding:1rem}
#turbobook-error{margin:0;padding:1rem;color:#c23400;font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap}
#turbobook-error.under{margin-top:1rem;border-top:1px solid #f3b9a7;background:#fff5f2}
html:active-view-transition-type(${HOLD})::view-transition-group(*),html:active-view-transition-type(${HOLD})::view-transition-old(*),html:active-view-transition-type(${HOLD})::view-transition-new(*){animation:none}
html:active-view-transition-type(${HOLD})::view-transition-old(*){display:none}`;
