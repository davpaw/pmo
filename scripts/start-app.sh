#!/usr/bin/env bash
# Starts the real HigherEd app with sign-in as the entry: the platform API (simulated sign-in, demonstration data,
# this machine only) and the ui-suite front end. Open http://localhost:$APP_PORT/ and you are asked to sign in.
#   APP_PORT (default 5181)  API_PORT (default 8787)  ./scripts/stop-app.sh stops both.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT_DIR/.run"
APP_PORT="${APP_PORT:-5181}"
API_PORT="${API_PORT:-8787}"
API_PID="$RUN_DIR/app-api.pid"
UI_PID="$RUN_DIR/app-ui.pid"

mkdir -p "$RUN_DIR"
cd "$ROOT_DIR"

alive() { [[ -f "$1" ]] && kill -0 "$(cat "$1")" 2>/dev/null; }
busy() { lsof -ti tcp:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

if alive "$API_PID" || alive "$UI_PID"; then
  echo "The app is already running. Run ./scripts/stop-app.sh first."
  exit 0
fi
rm -f "$API_PID" "$UI_PID"

for port in "$API_PORT" "$APP_PORT"; do
  if busy "$port"; then
    echo "Port $port is already in use by another program. Free it or set APP_PORT / API_PORT." >&2
    exit 1
  fi
done

# Reinstall when dependencies changed since the last start (a merge can add packages the server imports).
STAMP="$RUN_DIR/app-deps.stamp"
if [[ ! -d node_modules || ! -f "$STAMP" || package.json -nt "$STAMP" || package-lock.json -nt "$STAMP" ]]; then
  echo "Installing dependencies..."
  npm install
  touch "$STAMP"
fi

# "localhost" for both so the sign-in cookie is shared between the app and the API.
NODE_ENV=development PLATFORM_HOST=localhost PLATFORM_PORT="$API_PORT" \
  PLATFORM_DEMONSTRATION_DATA=true PLATFORM_OIDC_STUB=true \
  PLATFORM_ORIGINS="http://localhost:$APP_PORT" PLATFORM_DATA_DIR="$ROOT_DIR/.data/platform" \
  nohup node scripts/serve-platform.mjs >"$RUN_DIR/app-api.log" 2>&1 &
echo $! >"$API_PID"

VITE_PLATFORM_API_URL="http://localhost:$API_PORT" \
  nohup npm --workspace @highered/ui-suite run dev -- --host localhost --port "$APP_PORT" >"$RUN_DIR/app-ui.log" 2>&1 &
echo $! >"$UI_PID"

for _ in {1..30}; do
  if curl -fs --max-time 1 "http://localhost:$API_PORT/v1/platform/health" >/dev/null 2>&1 \
     && curl -s --max-time 1 -o /dev/null "http://localhost:$APP_PORT/" 2>&1; then
    echo "HigherEd is running."
    echo "  App (sign-in entry): http://localhost:$APP_PORT/"
    echo "  Pick a person:       http://localhost:$API_PORT/v1/platform/auth/login"
    echo "  Logs:                $RUN_DIR/app-api.log, $RUN_DIR/app-ui.log"
    exit 0
  fi
  sleep 1
done

echo "Failed to start. Recent logs:" >&2
tail -n 30 "$RUN_DIR/app-api.log" "$RUN_DIR/app-ui.log" >&2 || true
"$ROOT_DIR/scripts/stop-app.sh" >/dev/null 2>&1 || true
exit 1
