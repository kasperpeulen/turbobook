// Starts (or restarts) the dev server, on all interfaces, detached from the shell that started it.
// Usage: pnpm node tools/dev.ts   PORT=6710 pnpm node tools/dev.ts for another worktree.   Logs: /tmp/turbobook-dev-$PORT.log
import path from 'node:path';

import { startDetached } from './detached.ts';

const port = process.env.PORT ?? '6700';
const pid = await startDetached({
  name: 'dev',
  port,
  cwd: path.join(import.meta.dirname, '../host'),
  args: ['node_modules/vite/bin/vite.js', '--port', port, '--strictPort', '--host', '0.0.0.0'],
});
console.log(`dev server: http://localhost:${port}/__turbobook/ (pid ${pid})`);
