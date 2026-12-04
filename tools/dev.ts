// Starts (or restarts) the dev server, on all interfaces, detached from the shell that started it.
// Usage: pnpm node tools/dev.ts   PORT=6710 pnpm node tools/dev.ts for another worktree.   Logs: /tmp/turbobook-dev-$PORT.log
// `PROJECT=examples/vue` starts that project's instead of the host's (`tools/project.ts`).

import { startDetached } from './detached.ts';
import { project } from './project.ts';

const port = process.env.PORT ?? '6700';
const pid = await startDetached({
  name: 'dev',
  port,
  cwd: project,
  args: ['node_modules/vite/bin/vite.js', '--port', port, '--strictPort', '--host', '0.0.0.0'],
});
console.log(`dev server: http://localhost:${port}/__turbobook/ (pid ${pid})`);
