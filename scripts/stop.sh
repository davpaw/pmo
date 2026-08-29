#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT_DIR/.run"
PID_FILE="$RUN_DIR/highered-vite.pid"
PORT=4173

cd "$ROOT_DIR"

find_running_pid() {
  local port_pid port_cmd
  port_pid="$(lsof -ti tcp:"$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
  if [[ -z "$port_pid" ]]; then
    return 1
  fi

  port_cmd="$(ps -p "$port_pid" -o command= 2>/dev/null || true)"
  if [[ "$port_cmd" == *"vite"* && "$port_cmd" == *"$ROOT_DIR"* ]]; then
    printf '%s\n' "$port_pid"
    return 0
  fi

  return 1
}

stop_pid() {
  local target_pid="$1"
  echo "Stopping HigherEd (PID $target_pid)..."
  kill "$target_pid"

  for _ in {1..10}; do
    if ! kill -0 "$target_pid" 2>/dev/null; then
      rm -f "$PID_FILE"
      echo "Stopped successfully."
      return 0
    fi

    sleep 1
  done

  echo "Process did not exit gracefully; forcing stop."
  kill -9 "$target_pid"
  rm -f "$PID_FILE"
  echo "Stopped successfully."
  return 0
}

if [[ ! -f "$PID_FILE" ]]; then
  DISCOVERED_PID="$(find_running_pid || true)"
  if [[ -n "$DISCOVERED_PID" ]]; then
    echo "$DISCOVERED_PID" >"$PID_FILE"
    stop_pid "$DISCOVERED_PID"
    exit 0
  fi

  echo "HigherEd is not running."
  exit 0
fi

SERVER_PID="$(cat "$PID_FILE")"

if [[ -z "$SERVER_PID" ]]; then
  rm -f "$PID_FILE"
  echo "Removed empty PID file."
  DISCOVERED_PID="$(find_running_pid || true)"
  if [[ -n "$DISCOVERED_PID" ]]; then
    echo "$DISCOVERED_PID" >"$PID_FILE"
    stop_pid "$DISCOVERED_PID"
  fi
  exit 0
fi

if ! kill -0 "$SERVER_PID" 2>/dev/null; then
  rm -f "$PID_FILE"
  echo "Removed stale PID file for process $SERVER_PID."
  DISCOVERED_PID="$(find_running_pid || true)"
  if [[ -n "$DISCOVERED_PID" ]]; then
    echo "$DISCOVERED_PID" >"$PID_FILE"
    stop_pid "$DISCOVERED_PID"
  fi
  exit 0
fi

stop_pid "$SERVER_PID"
