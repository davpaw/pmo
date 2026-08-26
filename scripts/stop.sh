#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT_DIR/.run"
PID_FILE="$RUN_DIR/highered-vite.pid"

cd "$ROOT_DIR"

if [[ ! -f "$PID_FILE" ]]; then
  echo "HigherEd is not running."
  exit 0
fi

SERVER_PID="$(cat "$PID_FILE")"

if [[ -z "$SERVER_PID" ]]; then
  rm -f "$PID_FILE"
  echo "Removed empty PID file."
  exit 0
fi

if ! kill -0 "$SERVER_PID" 2>/dev/null; then
  rm -f "$PID_FILE"
  echo "Removed stale PID file for process $SERVER_PID."
  exit 0
fi

echo "Stopping HigherEd (PID $SERVER_PID)..."
kill "$SERVER_PID"

for _ in {1..10}; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    rm -f "$PID_FILE"
    echo "Stopped successfully."
    exit 0
  fi

  sleep 1
done

echo "Process did not exit gracefully; forcing stop."
kill -9 "$SERVER_PID"
rm -f "$PID_FILE"
echo "Stopped successfully."
