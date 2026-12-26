import { createRootRoute, HeadContent, Link, Scripts } from '@tanstack/react-router';

import styles from '../styles.css?url';

export const Route = createRootRoute({
  head: () => ({
    meta: [{ charSet: 'utf-8' }, { title: 'Notes' }],
    links: [{ rel: 'stylesheet', href: styles }],
  }),
  shellComponent: ({ children }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <header>
          <Link to="/">All notes</Link>
        </header>
        <main>{children}</main>
        <Scripts />
      </body>
    </html>
  ),
});
