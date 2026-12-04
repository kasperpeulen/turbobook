#!/bin/sh
# Serves the static build on port 6701, on all interfaces, detached from the shell.
# Usage: tools/static.sh [dir]   (default: host/storybook-static)   Logs: /tmp/storybook-from-scratch-static.log
cd "$(dirname "$0")/.." || exit 1
PIDFILE=/tmp/storybook-from-scratch-static.pid
[ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null && sleep 0.5
nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' node tools/serve.mjs "${1:-host/storybook-static}" 6701 > /tmp/storybook-from-scratch-static.log 2>&1 &
echo $! > "$PIDFILE"
echo "static build: http://localhost:6701/ (pid $(cat "$PIDFILE"))"
