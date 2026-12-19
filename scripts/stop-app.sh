#!/usr/bin/env bash
# Stops only what scripts/start-app.sh started: the demo stack it recorded (API, suite and showcase).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_FILE="$ROOT_DIR/.run/app-stack.pid"
RECORD="$ROOT_DIR/.data/demo-suite/run.json"

if [[ ! -f "$PID_FILE" ]]; then echo "The app was not running."; exit 0; fi
PID="$(cat "$PID_FILE")"

# Ask the stack to stop itself from its own record, which signals every process group it started.
[[ -f "$RECORD" ]] && node "$ROOT_DIR/scripts/demo-suite.mjs" stop >/dev/null 2>&1 || true
for _ in {1..20}; do
  kill -0 "$PID" 2>/dev/null || break
  sleep 0.5
done
if kill -0 "$PID" 2>/dev/null; then kill "$PID" 2>/dev/null || true; sleep 1; kill -0 "$PID" 2>/dev/null && kill -9 "$PID" 2>/dev/null || true; fi

rm -f "$PID_FILE"
echo "HigherEd app stopped."
