#!/bin/sh
# Serves the static build, on all interfaces, detached from the shell that started it. Run it again
# after every build: the file server reads the list of files once, when it starts.
# Usage: tools/static.sh [dir]   STATIC_PORT=6711 tools/static.sh for another worktree.   Logs: /tmp/storybook-from-scratch-static-$STATIC_PORT.log
cd "$(dirname "$0")/.." || exit 1
PORT=${STATIC_PORT:-6701}
# The pid file is in this checkout, so this never stops the server of another worktree.
mkdir -p node_modules/.cache && PIDFILE=$PWD/node_modules/.cache/static-$PORT.pid
[ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null && sleep 0.5
nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' node tools/serve.mjs "${1:-host/storybook-static}" "$PORT" > "/tmp/storybook-from-scratch-static-$PORT.log" 2>&1 &
echo $! > "$PIDFILE"
echo "static build: http://localhost:$PORT/ (pid $(cat "$PIDFILE"))"
