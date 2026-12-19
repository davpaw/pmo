#!/usr/bin/env bash
# Starts the real HigherEd app with sign-in as the entry, on one 127.0.0.1 origin. It runs the existing demo stack
# (scripts/demo-suite.mjs): the platform API with simulated sign-in and demonstration data, the ui-suite, which proxies
# /v1/ to the API so the sign-in cookie, CORS and the return after sign-in all stay on the suite's origin, and the
# suite showcase. This machine only; nothing is deployed.
#   APP_PORT (default 5181)  API_PORT (default 8787)  SHOWCASE_PORT (default 5182)  ./scripts/stop-app.sh stops it.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT_DIR/.run"
APP_PORT="${APP_PORT:-5181}"
API_PORT="${API_PORT:-8787}"
SHOWCASE_PORT="${SHOWCASE_PORT:-5182}"
PID_FILE="$RUN_DIR/app-stack.pid"
LOG_FILE="$RUN_DIR/app-stack.log"
STAMP="$RUN_DIR/app-deps.stamp"
HOST=127.0.0.1

mkdir -p "$RUN_DIR"
cd "$ROOT_DIR"

if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "The app is already running at http://$HOST:$APP_PORT/. Run ./scripts/stop-app.sh first."
  exit 0
fi
rm -f "$PID_FILE"

for port in "$API_PORT" "$APP_PORT" "$SHOWCASE_PORT"; do
  if lsof -ti tcp:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port is already in use by another program. Free it or set APP_PORT / API_PORT / SHOWCASE_PORT." >&2
    exit 1
  fi
done

# Reinstall when dependencies changed since the last start (a merge can add packages the server imports).
if [[ ! -d node_modules || ! -f "$STAMP" || package.json -nt "$STAMP" || package-lock.json -nt "$STAMP" ]]; then
  echo "Installing dependencies..."
  npm install
  touch "$STAMP"
fi

nohup node scripts/demo-suite.mjs --api-port "$API_PORT" --suite-port "$APP_PORT" --showcase-port "$SHOWCASE_PORT" >"$LOG_FILE" 2>&1 &
echo $! >"$PID_FILE"

for _ in {1..120}; do
  if ! kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then break; fi
  if curl -fs --max-time 1 "http://$HOST:$APP_PORT/v1/platform/health" >/dev/null 2>&1; then
    echo "HigherEd is running (local only, simulated sign-in, demonstration data)."
    echo "  App (sign-in entry): http://$HOST:$APP_PORT/"
    echo "  Sign in as:          http://$HOST:$APP_PORT/v1/platform/auth/login?login_hint=student  (also advisor, registrar, bursar, admin, auditor)"
    echo "  Log:                 $LOG_FILE"
    exit 0
  fi
  sleep 1
done

echo "Failed to start. Recent log:" >&2
tail -n 30 "$LOG_FILE" >&2 || true
"$ROOT_DIR/scripts/stop-app.sh" >/dev/null 2>&1 || true
exit 1
