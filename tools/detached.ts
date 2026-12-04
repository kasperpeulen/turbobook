// Starts a server that outlives the shell, and the task, that started it. And stops the one this
// checkout started on the same port before. `tools/dev.ts` and `tools/static.ts` are the two servers.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const root = path.join(import.meta.dirname, '..');

/** What a process runs, as `ps` shows it. */
const commandOf = (pid: number) =>
  execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' });

/**
 * The processes that listen on `port`, as the system says: one on either IP family, and of any
 * checkout. `lsof` says nothing, and exits with 1, when nobody does.
 */
const listeners = (port: string) => {
  try {
    return execFileSync('lsof', ['-t', `-iTCP:${port}`, '-sTCP:LISTEN'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .filter(Boolean)
      .map(Number);
  } catch (error) {
    if ((error as { status?: number }).status === 1) return [];
    throw error;
  }
};

const running = (pid: number) => {
  try {
    // Signal 0 sends nothing: it only asks whether the process is there.
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

/**
 * `args` is what Node runs, in `cwd`. The log is `/tmp/turbobook-<name>-<port>.log`. Returns the
 * server's process id, which is also in a file in this checkout: so a second worktree on the same
 * port fails to start, and does not stop this one's server.
 */
export async function startDetached({
  name,
  port,
  cwd,
  args,
}: {
  name: string;
  port: string;
  cwd: string;
  args: string[];
}): Promise<number> {
  const pidFile = path.join(root, 'node_modules/.cache', `${name}-${port}.pid`);
  mkdirSync(path.dirname(pidFile), { recursive: true });

  // The server that runs already is asked to stop, and is waited for: its port is free once it is gone.
  // (`a+` makes the file when there is none: it is then empty, and names no process.)
  const before = Number(readFileSync(pidFile, { encoding: 'utf8', flag: 'a+' }));
  // A process id is used again after a server is gone. So only a process that runs this server's script is stopped.
  if (before > 0 && running(before) && commandOf(before).includes(args[0])) {
    process.kill(before);
    for (let waited = 0; running(before) && waited < 5000; waited += 50) await delay(50);
    if (running(before))
      throw new Error(
        `The ${name} server on port ${port} (process ${before}) did not stop within five seconds. Stop it, and run this again.`,
      );
  }

  // A server this checkout did not start (another worktree's, or one started by hand) may hold the
  // port. A new one would then fail to start, and a check would ask the old one: what old code does.
  const [holder] = listeners(port);
  if (holder) {
    const command = (() => {
      try {
        return `: ${commandOf(holder).trim()}`;
      } catch {
        return '';
      }
    })();
    throw new Error(
      `Port ${port} is held by process ${holder}, which is not the ${name} server this checkout started${command}\nStop it, or start this ${name} server on another port.`,
    );
  }

  const log = openSync(`/tmp/turbobook-${name}-${port}.log`, 'w');
  // `detached` makes the server the leader of a session of its own, so nothing that ends the shell reaches it.
  // The repository's own Node, which pnpm installs from devEngines.runtime in package.json: not the shell's.
  const server = spawn(path.join(root, 'node_modules/.bin/node'), args, {
    cwd,
    detached: true,
    stdio: ['ignore', log, log],
  });
  writeFileSync(pidFile, String(server.pid));
  // It is up when it listens on its port, and it failed when it is gone before that: Vite stops a
  // second dev server of the same project, for one. Then this says why, from its log.
  for (const started = Date.now(); !listeners(port).includes(server.pid!); await delay(100)) {
    const gone = server.exitCode !== null || server.signalCode !== null;
    if (gone || Date.now() - started > 60_000) {
      if (!gone) server.kill();
      throw new Error(
        `The ${name} server on port ${port} did not start${gone ? '' : ' within a minute, and was stopped'}. Its log, /tmp/turbobook-${name}-${port}.log:\n${readFileSync(`/tmp/turbobook-${name}-${port}.log`, 'utf8').slice(-2000)}`,
      );
    }
  }
  // This script does not wait for it any longer.
  server.unref();
  return server.pid!;
}
