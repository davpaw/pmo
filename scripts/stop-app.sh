#!/usr/bin/env bash
# Stops only what scripts/start-app.sh started (by its saved process ids and their children).
set -euo pipefail

RUN_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.run"

kill_tree() {
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do kill_tree "$child"; done
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    sleep 1
    kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
  fi
}

stopped=0
for name in app-ui app-api; do
  file="$RUN_DIR/$name.pid"
  if [[ -f "$file" ]]; then
    pid="$(cat "$file")"
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then kill_tree "$pid"; stopped=1; fi
    rm -f "$file"
  fi
done
[[ $stopped == 1 ]] && echo "HigherEd app stopped." || echo "The app was not running."
