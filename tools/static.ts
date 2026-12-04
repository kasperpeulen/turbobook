// Serves the static build, on all interfaces, detached from the shell that started it. Run it again
// after every build: the file server reads the list of files once, when it starts.
// Usage: pnpm node tools/static.ts [dir]   (by default the build of the host, or of the project `PROJECT` names)   STATIC_PORT=6711 pnpm node tools/static.ts for another worktree.   Logs: /tmp/turbobook-static-$STATIC_PORT.log
import path from 'node:path';

import { startDetached } from './detached.ts';
import { PROJECT } from './project.ts';

const port = process.env.STATIC_PORT ?? '6701';
const [dir = `${PROJECT}/turbobook-static`] = process.argv.slice(2);
const pid = await startDetached({
  name: 'static',
  port,
  cwd: path.join(import.meta.dirname, '..'),
  args: ['tools/serve.ts', dir, port],
});
console.log(`static build: http://localhost:${port}/ (pid ${pid})`);
