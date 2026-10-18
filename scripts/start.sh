#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT_DIR/.run"
PID_FILE="$RUN_DIR/highered-vite.pid"
LOG_FILE="$RUN_DIR/highered-vite.log"
STAMP_FILE="$RUN_DIR/deps-installed.stamp"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-4170}"

cleanup_pid_tree() {
  local target_pid="${1:-}"
  if [[ -z "$target_pid" ]] || ! [[ "$target_pid" =~ ^[0-9]+$ ]]; then
    return 0
  fi

  for child_pid in $(pgrep -P "$target_pid" 2>/dev/null || true); do
    cleanup_pid_tree "$child_pid"
  done

  if kill -0 "$target_pid" 2>/dev/null; then
    kill "$target_pid" 2>/dev/null || true
    sleep 1
    if kill -0 "$target_pid" 2>/dev/null; then
      kill -9 "$target_pid" 2>/dev/null || true
    fi
  fi
}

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

if [[ -f "$LOG_FILE" ]]; then
  rm -f "$LOG_FILE"
fi

PORT_PID="$(lsof -ti tcp:"$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
if [[ -n "$PORT_PID" ]]; then
  PORT_CMD="$(ps -p "$PORT_PID" -o command= 2>/dev/null || true)"
  if [[ "$PORT_CMD" == *"vite"* && "$PORT_CMD" == *"$ROOT_DIR"* ]]; then
    echo "HigherEd is already running on http://$HOST:$PORT"
    echo "PID: $PORT_PID"
    echo "$PORT_PID" >"$PID_FILE"
    echo "Log: $LOG_FILE"
    exit 0
  fi

  for CANDIDATE_PORT in $(seq $((PORT + 1)) $((PORT + 20))); do
    if ! lsof -ti tcp:"$CANDIDATE_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
      echo "Port $PORT is already in use by PID $PORT_PID. Falling back to port $CANDIDATE_PORT."
      PORT="$CANDIDATE_PORT"
      break
    fi
  done
fi

if [[ -n "${PORT_PID:-}" ]] && ! kill -0 "$PORT_PID" 2>/dev/null; then
  PORT_PID=""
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

for _ in {1..10}; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    break
  fi

  if curl --silent --max-time 1 "http://$HOST:$PORT" >/dev/null 2>&1; then
    echo "Started successfully."
    echo "PID: $SERVER_PID"
    echo "Log: $LOG_FILE"
    exit 0
  fi

  sleep 1
done

echo "Failed to start HigherEd. Check $LOG_FILE"
if [[ -f "$LOG_FILE" ]]; then
  tail -n 60 "$LOG_FILE"
fi
cleanup_pid_tree "$SERVER_PID"
rm -f "$PID_FILE"
exit 1
