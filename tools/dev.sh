#!/bin/sh
# Starts (or restarts) the dev server of a project, on all interfaces, detached from the shell that started it.
# Usage: tools/dev.sh [project]   The project is `host` unless another is named: `PORT=6780 tools/dev.sh packages/sb`
#        is the manager's own Storybook. PORT=6710 tools/dev.sh for another worktree.   Logs: /tmp/storybook-from-scratch-dev-$PORT.log
ROOT=$(cd "$(dirname "$0")/.." && pwd) || exit 1
cd "$ROOT/${1:-host}" || exit 1
PORT=${PORT:-6700}
# The pid file is in this checkout: a second worktree on the same port fails to start, and does not stop this one's server.
mkdir -p "$ROOT/node_modules/.cache" && PIDFILE=$ROOT/node_modules/.cache/dev-$PORT.pid
[ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null && sleep 0.5
# A new session, so the server outlives the shell (and the task) that started it.
nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' node node_modules/vite/bin/vite.js --port "$PORT" --strictPort --host 0.0.0.0 > "/tmp/storybook-from-scratch-dev-$PORT.log" 2>&1 &
echo $! > "$PIDFILE"
echo "dev server: http://localhost:$PORT/__storybook/ (pid $(cat "$PIDFILE"))"
