#!/bin/sh
# Starts (or restarts) the dev server on port 6700, on all interfaces, detached from the shell.
# Usage: tools/dev.sh            Logs: /tmp/storybook-from-scratch-dev.log
cd "$(dirname "$0")/../host" || exit 1
PIDFILE=/tmp/storybook-from-scratch-dev.pid
[ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null && sleep 0.5
nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' node node_modules/vite/bin/vite.js --port 6700 --strictPort --host 0.0.0.0 > /tmp/storybook-from-scratch-dev.log 2>&1 &
echo $! > "$PIDFILE"
echo "dev server: http://localhost:6700/__storybook/ (pid $(cat "$PIDFILE"))"
