// Starts a process that is not the agent's task's: it starts it detached, without the task's
// mark, prints its id and exits at once.
// Usage (by tools/detached.ts): node tools/launch.ts <log> <cwd> <command> [args…]
//
// On macOS, T3 Code ends, with SIGKILL, what an agent's task leaves behind when the task ends: every
// descendant it saw while polling (once a second, while the task works), and every process started
// since whose environment carries the task's mark, `T3CODE_CLAUDE_CLI=<id>`, read with `ps -E`,
// wherever it hangs in the tree. A server started here is meant to outlive that task, so it is
// started without the mark, and its parent exits at once: a dev server that took seconds to come
// up as the task's own child was seen by that poll.
//
// Not on Linux: there T3 Code runs the agent in a systemd scope of its own and stops that scope,
// with every process in it, when the task ends; a server leaves it only when it is started in a
// scope of its own (`systemd-run --user --scope`), which this does not do.
import { spawn } from 'node:child_process';
import { openSync, writeSync } from 'node:fs';

const [log, cwd, command, ...args] = process.argv.slice(2);
const out = openSync(log, 'w');
// A log whose server stopped says so at its end (the dev server does): one that does not was killed.
writeSync(out, `Started at ${new Date().toISOString()}: ${[command, ...args].join(' ')}\n`);
const env = { ...process.env };
delete env.T3CODE_CLAUDE_CLI;
// `detached`: the leader of a session of its own, so nothing that ends a shell reaches it either.
const child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', out, out] });
child.unref();
console.log(child.pid);
