#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT_DIR/.run"
PID_FILE="$RUN_DIR/highered-vite.pid"
LOG_FILE="$RUN_DIR/highered-vite.log"
STAMP_FILE="$RUN_DIR/deps-installed.stamp"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-4173}"

mkdir -p "$RUN_DIR"

cd "$ROOT_DIR"

if [[ -f "$PID_FILE" ]]; then
  EXISTING_PID="$(cat "$PID_FILE")"

  if [[ -n "$EXISTING_PID" ]] && kill -0 "$EXISTING_PID" 2>/dev/null; then
    echo "HigherEd is already running on http://$HOST:$PORT"
    echo "PID: $EXISTING_PID"
    echo "Log: $LOG_FILE"
    exit 0
  fi

  rm -f "$PID_FILE"
fi

if [[ ! -d "$ROOT_DIR/node_modules" || ! -f "$STAMP_FILE" || "$ROOT_DIR/package.json" -nt "$STAMP_FILE" || "$ROOT_DIR/package-lock.json" -nt "$STAMP_FILE" ]]; then
  echo "Installing dependencies..."
  npm install
  touch "$STAMP_FILE"
fi

echo "Starting HigherEd on http://$HOST:$PORT"
nohup npm run dev -- --host "$HOST" --port "$PORT" >"$LOG_FILE" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" >"$PID_FILE"

sleep 2

if kill -0 "$SERVER_PID" 2>/dev/null; then
  echo "Started successfully."
  echo "PID: $SERVER_PID"
  echo "Log: $LOG_FILE"
  exit 0
fi

echo "Failed to start HigherEd. Check $LOG_FILE"
rm -f "$PID_FILE"
exit 1
