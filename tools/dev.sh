#!/bin/sh
# Starts (or restarts) the dev server, on all interfaces, detached from the shell that started it.
# Usage: tools/dev.sh            PORT=6710 tools/dev.sh for another worktree.   Logs: /tmp/turbobook-dev-$PORT.log
cd "$(dirname "$0")/../host" || exit 1
PORT=${PORT:-6700}
# The pid file is in this checkout: a second worktree on the same port fails to start, and does not stop this one's server.
mkdir -p ../node_modules/.cache && PIDFILE=$PWD/../node_modules/.cache/dev-$PORT.pid
[ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null && sleep 0.5
# A new session, so the server outlives the shell (and the task) that started it.
# The repository's own Node, which pnpm installs from devEngines.runtime in package.json: not the shell's.
nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' ../node_modules/.bin/node node_modules/vite/bin/vite.js --port "$PORT" --strictPort --host 0.0.0.0 > "/tmp/turbobook-dev-$PORT.log" 2>&1 &
echo $! > "$PIDFILE"
echo "dev server: http://localhost:$PORT/__turbobook/ (pid $(cat "$PIDFILE"))"
