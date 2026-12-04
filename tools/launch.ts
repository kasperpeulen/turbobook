// Starts a process that is nobody's child: it starts it detached, prints its id and exits at once.
// Usage (by tools/detached.ts): node tools/launch.ts <log> <cwd> <command> [args…]
//
// An agent's task ends the processes it saw among its descendants, with SIGKILL, when it ends:
// a server that `tools/detached.ts` had started itself, and waited for while it came up, was one.
// Started from here its parent is gone within moments, so the server never stays the task's.
import { spawn } from 'node:child_process';
import { openSync, writeSync } from 'node:fs';

const [log, cwd, command, ...args] = process.argv.slice(2);
const out = openSync(log, 'w');
// A log whose server stopped says so at its end (the dev server does): one that does not was killed.
writeSync(out, `Started at ${new Date().toISOString()}: ${[command, ...args].join(' ')}\n`);
// `detached`: the leader of a session of its own, so nothing that ends a shell reaches it either.
const child = spawn(command, args, { cwd, detached: true, stdio: ['ignore', out, out] });
child.unref();
console.log(child.pid);
